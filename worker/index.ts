/**
 * Cloudflare Worker: liefert die App (Ordner dist) aus und stellt unter /api die Themenliste bereit.
 * Quelle ist die Excel-Datei in OneDrive: Spalte G (Name) und H (Bibelstellen) werden direkt dort eingetragen.
 */
import type { Env } from './env'
import { names } from './env'
import type { CellUpdate } from './xlsx'
import { extractTopics, sameName, NAME_COL, REFS_COL, INFO_COLS, EXTRA_FROM, type Topic, type TopicTable } from './topics'
import { SetupError, exchangeToken, authBase, redirectUri, SCOPES, oneDrive } from './onedrive'
import { localStore, sheetStub } from './sheetStore'
import { readSheet } from './xlsx'
import { backend, backendKind, type Backend } from './backends'
import { parseRefs, joinRefs } from '../src/shared/bible'
import type { StateDTO, TopicDTO, SaveResult, ColumnDTO } from '../src/shared/api'

class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } })

async function isConnected(env: Env) {
  const kind = backendKind(env)
  if (kind === 'google') return !!env.GOOGLE_TOKEN
  if (kind === 'local') return true
  return !!(await env.DATA.get('ms:refresh'))
}

interface Pending {
  name?: string
  refs?: string
  /** neues Thema (A–F), noch nicht in der Tabelle */
  add?: string[]
  /** geänderte Angaben A–F (Datum als JJJJ-MM-TT) */
  edit?: string[]
  ts: number
}

async function listValues<T>(env: Env, prefix: string): Promise<Map<string, T>> {
  const out = new Map<string, T>()
  let cursor: string | undefined
  do {
    const page = await env.DATA.list({ prefix, cursor })
    await Promise.all(
      page.keys.map(async (k) => {
        const v = await env.DATA.get<T>(k.name, 'json')
        if (v) out.set(k.name.slice(prefix.length), v)
      }),
    )
    cursor = page.list_complete ? undefined : page.cursor
  } while (cursor)
  return out
}

function layout(t: TopicTable) {
  const h = t.headers.slice(0, INFO_COLS)
  let titleCol = h.findIndex((x) => /them|titel|predigt|inhalt/i.test(x) && !/art$/i.test(x))
  if (titleCol < 0) {
    let bestLen = -1
    for (let c = 0; c < INFO_COLS; c++) {
      const vals = t.topics.map((x) => x.cells[c]).filter((v) => v && !/^[\d.,:\-\s]+$/.test(v))
      const len = vals.reduce((s, v) => s + v.length, 0) / Math.max(1, t.topics.length)
      if (len > bestLen) [titleCol, bestLen] = [c, len]
    }
  }
  const dateCol = t.colKinds.findIndex((k) => k === 'date')
  // gruppieren nach Datum und (falls vorhanden) der Art der Jugendstunde
  const artCol = h.findIndex((x, i) => i !== titleCol && /art\b|art$|reihe|anlass/i.test(x))
  const groupCols = [dateCol, artCol].filter((c) => c >= 0)
  // Ersatztitel, wenn der Thementitel leer ist: z. B. "Einleitung – Funk Ben-Luca"
  let fallbackCols = h
    .map((x, i) => (i !== titleCol && !groupCols.includes(i) && /bezeichnung|name|redner|sprecher|beitrag/i.test(x) && !/datei/i.test(x) ? i : -1))
    .filter((i) => i >= 0)
  if (!fallbackCols.length) fallbackCols = h.map((_, i) => i).filter((i) => i !== titleCol && !groupCols.includes(i)).slice(0, 2)
  return { titleCol, groupCols, fallbackCols }
}

function columns(t: TopicTable): ColumnDTO[] {
  return Array.from({ length: INFO_COLS }, (_, i) => {
    const vals = t.topics.map((x) => x.cells[i]).filter(Boolean)
    const distinct = [...new Set(vals)]
    const kind = t.colKinds[i] === 'date' ? 'date' : t.colKinds[i] === 'number' ? 'number' : 'text'
    return {
      label: t.headers[i] || String.fromCharCode(65 + i),
      kind,
      options: kind === 'text' && distinct.length <= 25 && distinct.length <= vals.length / 2 ? distinct.sort((a, b) => a.localeCompare(b, 'de')) : [],
      last: vals[vals.length - 1] ?? '',
    }
  })
}

function toDTO(t: Topic, p?: Pending, draft?: string[]): TopicDTO {
  return {
    key: t.key,
    row: t.row,
    cells: t.cells,
    extra: t.extra,
    name: p?.name ?? t.name,
    refs: p?.refs ?? t.refs,
    pending: !!p,
    draft,
  }
}

async function load(env: Env, be: Backend = backend(env)) {
  const { sheet, rows, version } = await be.load()
  return { be, version, table: extractTopics(sheet, rows) }
}

/** neues Thema als Zeile (nur für die Anzeige, solange es noch aussteht) */
const pendingTopic = (key: string, cells: string[], row: number): Topic => ({ key, row, cells, extra: [], name: '', refs: '' })

/**
 * Änderungen (und alles, was noch aussteht) in die Tabelle schreiben.
 * check() prüft vor dem Schreiben gegen den frischen Stand (z. B. "schon vergeben").
 */
async function applyChanges(
  env: Env,
  changes: Map<string, Pending>,
  check?: (table: TopicTable, pending: Map<string, Pending>) => void,
): Promise<{ saved: 'sheet' | 'pending'; table: TopicTable; pending: Map<string, Pending> }> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const pending = await listValues<Pending>(env, 'pending:')
    const { be, version, table } = await load(env)
    check?.(table, pending)
    const all = new Map(pending)
    for (const [k, v] of changes) all.set(k, { ...all.get(k), ...v })
    const updates: CellUpdate[] = []
    const done: string[] = []
    let nextRow = table.nextRow
    const added: Topic[] = []
    for (const [key, p] of all) {
      let t = table.topics.find((x) => x.key === key)
      if (!t && p.add) {
        // neues Thema unten anhängen
        const row = nextRow++
        p.add.forEach((value, col) => {
          if (!value) return
          updates.push({ row, col, value, type: cellType(table, col, value), check: col === 0 ? Array(INFO_COLS).fill('') : undefined })
        })
        t = pendingTopic(key, p.add.map((v, i) => (table.colKinds[i] === 'date' ? isoToDe(v) : v)), row)
        added.push(t)
      }
      if (!t) {
        done.push(key) // Zeile gibt es nicht mehr (in der Tabelle gelöscht/geändert)
        continue
      }
      const check = p.add ? undefined : t.cells
      if (p.edit) {
        p.edit.forEach((value, col) => {
          const now = table.colKinds[col] === 'date' ? isoToDe(value) : value
          if (now !== t!.cells[col]) updates.push({ row: t!.row, col, value, type: cellType(table, col, value), check })
        })
      }
      if (p.name !== undefined && p.name !== t.name) updates.push({ row: t.row, col: NAME_COL, value: p.name, check })
      if (p.refs !== undefined && p.refs !== t.refs) updates.push({ row: t.row, col: REFS_COL, value: p.refs, check })
    }
    let result: 'ok' | 'conflict' | 'locked' = 'ok'
    if (updates.length) result = await be.write(updates, version)
    if (result === 'conflict') continue
    if (result === 'locked') {
      for (const [k, v] of changes) await env.DATA.put('pending:' + k, JSON.stringify({ ...pending.get(k), ...v, ts: Date.now() }))
      const fresh = { ...table, topics: [...table.topics, ...added] }
      return { saved: 'pending', table: fresh, pending: await listValues<Pending>(env, 'pending:') }
    }
    for (const k of [...pending.keys(), ...done]) await env.DATA.delete('pending:' + k)
    // neuen Stand zurückgeben
    const fresh = [...table.topics, ...added].map((t) => {
      const p = all.get(t.key)
      return p
        ? { ...t, cells: p.edit ? p.edit.map((v, i) => (table.colKinds[i] === 'date' ? isoToDe(v) : v)) : t.cells, name: p.name ?? t.name, refs: p.refs ?? t.refs }
        : t
    })
    return { saved: 'sheet', table: { ...table, topics: fresh }, pending: new Map() }
  }
  throw new HttpError(409, 'Die Tabelle wurde gerade mehrfach gleichzeitig geändert. Bitte noch einmal versuchen.')
}

const cellType = (table: TopicTable, col: number, value: string): CellUpdate['type'] =>
  table.colKinds[col] === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? 'date' : table.colKinds[col] === 'number' ? 'number' : 'text'

const isoToDe = (v: string) => {
  const m = v.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  return m ? `${m[3]}.${m[2]}.${m[1]}` : v
}

async function getState(env: Env): Promise<StateDTO> {
  const base = { columns: [], extraHeaders: [], nameHeader: '', refsHeader: '', titleCol: 0, fallbackCols: [], groupCols: [], names: names(env), topics: [] }
  if (!(await isConnected(env)))
    return {
      ...base,
      connected: false,
      setupMessage: backendKind(env) === 'google' ? 'In Cloudflare fehlt noch GOOGLE_TOKEN.' : 'Die App ist noch nicht mit OneDrive verbunden (/auth/login).',
    }
  const [{ table }, pending, drafts] = await Promise.all([load(env), listValues<Pending>(env, 'pending:'), listValues<string[]>(env, 'draft:')])
  const topics = table.topics.map((t) => toDTO(t, pending.get(t.key), drafts.get(t.key)))
  // neue Themen, die noch nicht in der Tabelle stehen
  let row = table.nextRow
  for (const [key, p] of pending)
    if (p.add && !table.topics.some((t) => t.key === key)) topics.push(toDTO(pendingTopic(key, p.add.map(isoToDe), row++), p))
  return {
    connected: true,
    backend: backendKind(env),
    sheet: table.sheet,
    columns: columns(table),
    extraHeaders: table.headers.slice(EXTRA_FROM),
    nameHeader: table.headers[NAME_COL] || 'Nachgehört von',
    refsHeader: table.headers[REFS_COL] || 'Bibelstellen',
    ...layout(table),
    names: names(env),
    topics,
  }
}

function effective(table: TopicTable, pending: Map<string, Pending>, key: string) {
  const p = pending.get(key)
  const t = table.topics.find((x) => x.key === key) ?? (p?.add ? pendingTopic(key, p.add, 0) : undefined)
  if (!t) throw new HttpError(404, 'Dieses Thema gibt es in der Tabelle nicht mehr. Bitte Liste neu laden.')
  return { ...t, name: p?.name ?? t.name, refs: p?.refs ?? t.refs }
}

async function api(request: Request, env: Env, path: string): Promise<Response> {
  const code = request.headers.get('X-App-Code') ?? new URL(request.url).searchParams.get('code')
  if (env.APP_CODE && code !== env.APP_CODE) throw new HttpError(401, 'Zugangscode fehlt oder ist falsch.')
  const known = names(env)

  if (path === '/api/state' && request.method === 'GET') return json(await getState(env))

  // Tabelle als Excel-Datei herunterladen
  if (path === '/api/export' && request.method === 'GET') {
    const be = backend(env)
    if (be.kind === 'google') throw new HttpError(400, 'Die Tabelle liegt in Google – dort über Datei → Herunterladen.')
    const { bytes } = await (be.kind === 'local' ? localStore(env) : oneDrive(env)).load()
    const today = new Date().toISOString().slice(0, 10)
    return new Response(bytes, {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="Jugendstunde_Themen_${today}.xlsx"`,
        'Cache-Control': 'no-store',
      },
    })
  }
  // komplette Tabelle ersetzen (nur mit ADMIN_KEY), z. B. für ein neues Jahr:
  // curl -X POST --data-binary @datei.xlsx "https://…/api/admin/upload?key=ADMIN_KEY"
  if (path === '/api/admin/upload' && request.method === 'POST') {
    if (!env.ADMIN_KEY || new URL(request.url).searchParams.get('key') !== env.ADMIN_KEY) throw new HttpError(403, 'Nicht erlaubt')
    const bytes = new Uint8Array(await request.arrayBuffer())
    readSheet(bytes, env.SHEET_NAME) // prüfen, ob die Datei lesbar ist
    await sheetStub(env).replace(bytes)
    return json({ ok: true })
  }

  if (request.method !== 'POST') throw new HttpError(404, 'Unbekannte Anfrage')
  const body = (await request.json()) as { key?: string; name?: string; refs?: string[]; cells?: string[] }
  const name = known.find((n) => sameName(n, String(body.name ?? '')))
  if (!name) throw new HttpError(400, 'Unbekannter Name')

  if (path === '/api/add') {
    const cells = Array.from({ length: INFO_COLS }, (_, i) => String(body.cells?.[i] ?? '').trim().slice(0, 500))
    if (!cells.some(Boolean)) throw new HttpError(400, 'Bitte mindestens ein Feld ausfüllen.')
    const key = 'neu-' + crypto.randomUUID().slice(0, 8)
    const r = await applyChanges(env, new Map([[key, { add: cells, ts: Date.now() }]]))
    // nach dem Speichern hat das Thema seinen festen Schlüssel aus A–F
    const t = r.table.topics.find((x) => x.key === key)
    const fresh = r.saved === 'sheet' ? (await load(env)).table.topics.find((x) => x.row === t?.row) : t
    return json({ ok: true, saved: r.saved, topic: fresh && toDTO(fresh, r.pending.get(fresh.key)) } satisfies SaveResult)
  }

  const key = String(body.key ?? '')
  if (!key) throw new HttpError(400, 'Thema fehlt')

  const reply = async (r: Awaited<ReturnType<typeof applyChanges>>) => {
    const t = r.table.topics.find((x) => x.key === key)
    const drafts = await env.DATA.get<string[]>('draft:' + key, 'json')
    return json({ ok: true, saved: r.saved, topic: t && toDTO(t, r.pending.get(key), drafts ?? undefined) } satisfies SaveResult)
  }

  switch (path) {
    case '/api/claim': {
      const r = await applyChanges(env, new Map([[key, { name, ts: Date.now() }]]), (table, pending) => {
        const t = effective(table, pending, key)
        if (t.name && !sameName(t.name, name)) throw new HttpError(409, `Dieses Thema hört schon ${t.name}.`)
      })
      return reply(r)
    }
    case '/api/release': {
      const r = await applyChanges(env, new Map([[key, { name: '', ts: Date.now() }]]), (table, pending) => {
        const t = effective(table, pending, key)
        if (!sameName(t.name, name)) throw new HttpError(409, 'Dieses Thema ist nicht dir zugeordnet.')
        if (t.refs) throw new HttpError(409, 'Für dieses Thema sind schon Bibelstellen eingetragen.')
      })
      await env.DATA.delete('draft:' + key)
      return reply(r)
    }
    case '/api/draft': {
      const refs = (body.refs ?? []).map(String).filter(Boolean).slice(0, 200)
      if (refs.length) await env.DATA.put('draft:' + key, JSON.stringify(refs))
      else await env.DATA.delete('draft:' + key)
      return json({ ok: true })
    }
    case '/api/edit': {
      const cells = Array.from({ length: INFO_COLS }, (_, i) => String(body.cells?.[i] ?? '').trim().slice(0, 500))
      if (!cells.some(Boolean)) throw new HttpError(400, 'Bitte mindestens ein Feld ausfüllen.')
      let row = 0
      const r = await applyChanges(env, new Map([[key, { edit: cells, ts: Date.now() }]]), (table, pending) => {
        row = effective(table, pending, key).row
      })
      if (r.saved === 'pending') return reply(r)
      // nach der Änderung hat das Thema einen neuen Schlüssel (aus A–F): Entwurf mitnehmen
      const fresh = (await load(env)).table.topics.find((x) => x.row === row)
      const draft = await env.DATA.get<string[]>('draft:' + key, 'json')
      if (fresh && fresh.key !== key && draft) {
        await env.DATA.put('draft:' + fresh.key, JSON.stringify(draft))
        await env.DATA.delete('draft:' + key)
      }
      return json({ ok: true, saved: r.saved, topic: fresh && toDTO(fresh, undefined, draft ?? undefined), oldKey: key })
    }
    case '/api/finish': {
      const refs = (body.refs ?? []).map(String).filter(Boolean)
      // noch einmal einheitlich schreiben (falls etwas von Hand eingetragen wurde)
      const normalized = refs.map((r) => {
        const p = parseRefs(r)
        return p.errors.length || p.refs.length !== 1 ? r.trim() : p.refs[0].text
      })
      const r = await applyChanges(env, new Map([[key, { name, refs: joinRefs(normalized), ts: Date.now() }]]), (table, pending) => {
        const t = effective(table, pending, key)
        if (t.name && !sameName(t.name, name)) throw new HttpError(409, `Dieses Thema hört ${t.name}.`)
      })
      await env.DATA.delete('draft:' + key)
      return reply(r)
    }
  }
  throw new HttpError(404, 'Unbekannte Anfrage')
}

const page = (title: string, body: string, status = 200) =>
  new Response(
    `<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<body style="font-family:system-ui,sans-serif;background:#15171a;color:#e9ebee;max-width:560px;margin:40px auto;padding:0 20px;line-height:1.5">
<h1 style="font-size:22px">${title}</h1>${body}<p><a style="color:#60a5fa" href="/">Zur App</a></p></body></html>`,
    { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } },
  )
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

async function auth(request: Request, env: Env, path: string): Promise<Response> {
  const url = new URL(request.url)
  if (path === '/auth/login') {
    if (!env.ADMIN_KEY) return page('Einrichtung', '<p>In Cloudflare fehlt noch das Geheimnis <b>ADMIN_KEY</b>.</p>', 500)
    if (url.searchParams.get('key') !== env.ADMIN_KEY)
      return page(
        'Mit OneDrive verbinden',
        `<form><p>Admin-Schlüssel (ADMIN_KEY aus Cloudflare):</p><input name="key" type="password" style="font-size:16px;padding:8px;width:100%"><p><button style="font-size:16px;padding:8px 16px">Weiter</button></p></form>`,
      )
    if (!env.MS_CLIENT_ID) return page('Einrichtung', '<p>In Cloudflare fehlt noch <b>MS_CLIENT_ID</b>.</p>', 500)
    const state = crypto.randomUUID()
    await env.DATA.put('auth:state:' + state, '1', { expirationTtl: 600 })
    const q = new URLSearchParams({
      client_id: env.MS_CLIENT_ID,
      response_type: 'code',
      redirect_uri: redirectUri(env, request),
      response_mode: 'query',
      scope: SCOPES,
      state,
      prompt: 'select_account',
    })
    return Response.redirect(`${authBase(env)}/authorize?${q}`, 302)
  }
  if (path === '/auth/callback') {
    const state = url.searchParams.get('state') ?? ''
    if (url.searchParams.get('error'))
      return page('Fehler', `<p>${esc(url.searchParams.get('error_description') ?? url.searchParams.get('error') ?? '')}</p>`, 400)
    if (!(await env.DATA.get('auth:state:' + state))) return page('Fehler', '<p>Anmeldung abgelaufen. Bitte noch einmal über /auth/login starten.</p>', 400)
    await env.DATA.delete('auth:state:' + state)
    try {
      await exchangeToken(env, { grant_type: 'authorization_code', code: url.searchParams.get('code') ?? '', redirect_uri: redirectUri(env, request) })
      await env.DATA.delete('ms:item:' + (env.EXCEL_SHARE_URL ?? '').trim())
      const { table } = await load(env)
      return page(
        'Verbunden ✓',
        `<p>Die App ist jetzt mit OneDrive verbunden.</p><p>Tabellenblatt <b>${esc(table.sheet)}</b>: ${table.topics.length} Themen gefunden${
          table.headerRow ? ` (Überschriften in Zeile ${table.headerRow})` : ''
        }.</p>`,
      )
    } catch (e) {
      return page('Fehler', `<p>${esc(e instanceof Error ? e.message : String(e))}</p>`, 500)
    }
  }
  return page('Nicht gefunden', '', 404)
}

export { SheetStore } from './sheetStore'

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    const path = url.pathname
    try {
      if (path.startsWith('/api/')) return await api(request, env, path)
      if (path.startsWith('/auth/')) return await auth(request, env, path)
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status)
      if (e instanceof SetupError) return json({ error: e.message, setup: true }, 503)
      console.error(e)
      return json({ error: e instanceof Error ? e.message : String(e) }, 500)
    }
    return env.ASSETS.fetch(request)
  },

  /** alle 10 Minuten: noch ausstehende Änderungen in die Excel-Datei nachtragen */
  async scheduled(_event: ScheduledController, env: Env): Promise<void> {
    const list = await env.DATA.list({ prefix: 'pending:', limit: 1 })
    if (!list.keys.length || !(await isConnected(env))) return
    await applyChanges(env, new Map())
  },
} satisfies ExportedHandler<Env>
