/**
 * Cloudflare Worker: liefert die App (Ordner dist) aus und stellt unter /api die Themenliste bereit.
 * Quelle ist die Excel-Datei in OneDrive: Spalte G (Name) und H (Bibelstellen) werden direkt dort eingetragen.
 */
import type { Env } from './env'
import { names } from './env'
import { readSheet, writeCells, type CellUpdate } from './xlsx'
import { extractTopics, sameName, NAME_COL, REFS_COL, type Topic, type TopicTable } from './topics'
import { oneDrive, devStore, isConnected, SetupError, exchangeToken, authBase, redirectUri, SCOPES, type FileStore } from './onedrive'
import { parseRefs, joinRefs } from '../src/shared/bible'
import type { StateDTO, TopicDTO, SaveResult } from '../src/shared/api'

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

const store = (env: Env): FileStore => (env.DEV_MODE === '1' ? devStore(env) : oneDrive(env))

interface Pending {
  name?: string
  refs?: string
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

function titleColumn(t: TopicTable): number {
  const byHeader = t.headers.slice(0, 6).findIndex((h) => /thema|titel|predigt|inhalt/i.test(h))
  if (byHeader >= 0) return byHeader
  let best = 0
  let bestLen = -1
  for (let c = 0; c < 6; c++) {
    const vals = t.topics.map((x) => x.cells[c]).filter(Boolean)
    const textual = vals.filter((v) => !/^[\d.,:\-\s]+$/.test(v))
    const len = textual.length ? textual.reduce((s, v) => s + v.length, 0) / t.topics.length : 0
    if (len > bestLen) {
      best = c
      bestLen = len
    }
  }
  return best
}

function toDTO(t: Topic, p?: Pending, draft?: string[]): TopicDTO {
  return {
    key: t.key,
    row: t.row,
    cells: t.cells,
    name: p?.name ?? t.name,
    refs: p?.refs ?? t.refs,
    pending: !!p,
    draft,
  }
}

async function load(env: Env) {
  const { bytes, etag } = await store(env).load()
  const sheet = readSheet(bytes, env.SHEET_NAME)
  return { bytes, etag, sheet, table: extractTopics(sheet) }
}

/**
 * Änderungen (und alles, was noch aussteht) in die Excel-Datei schreiben.
 * check() prüft vor dem Schreiben gegen den frischen Stand (z. B. "schon vergeben").
 */
async function applyChanges(
  env: Env,
  changes: Map<string, Pending>,
  check?: (table: TopicTable, pending: Map<string, Pending>) => void,
): Promise<{ saved: 'excel' | 'pending'; table: TopicTable; pending: Map<string, Pending> }> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const pending = await listValues<Pending>(env, 'pending:')
    const { bytes, etag, sheet, table } = await load(env)
    check?.(table, pending)
    const all = new Map(pending)
    for (const [k, v] of changes) all.set(k, { ...all.get(k), ...v })
    const updates: CellUpdate[] = []
    const gone: string[] = []
    for (const [key, p] of all) {
      const t = table.topics.find((x) => x.key === key)
      if (!t) {
        gone.push(key) // Zeile gibt es nicht mehr (in Excel gelöscht/geändert)
        continue
      }
      if (p.name !== undefined && p.name !== t.name) updates.push({ row: t.row, col: NAME_COL, value: p.name })
      if (p.refs !== undefined && p.refs !== t.refs) updates.push({ row: t.row, col: REFS_COL, value: p.refs })
    }
    let result: 'ok' | 'conflict' | 'locked' = 'ok'
    if (updates.length) result = await store(env).save(writeCells(bytes, sheet.path, updates), etag)
    if (result === 'conflict') continue
    if (result === 'locked') {
      for (const [k, v] of changes) await env.DATA.put('pending:' + k, JSON.stringify({ ...pending.get(k), ...v, ts: Date.now() }))
      return { saved: 'pending', table, pending: await listValues<Pending>(env, 'pending:') }
    }
    for (const k of [...pending.keys(), ...gone]) await env.DATA.delete('pending:' + k)
    // neuen Stand zurückgeben
    const fresh = table.topics.map((t) => {
      const p = all.get(t.key)
      return p ? { ...t, name: p.name ?? t.name, refs: p.refs ?? t.refs } : t
    })
    return { saved: 'excel', table: { ...table, topics: fresh }, pending: new Map() }
  }
  throw new HttpError(409, 'Die Excel-Datei wurde gerade mehrfach gleichzeitig geändert. Bitte noch einmal versuchen.')
}

async function getState(env: Env): Promise<StateDTO> {
  const base = { headers: [], titleCol: 0, names: names(env), topics: [] }
  if (!(await isConnected(env))) return { ...base, connected: false, setupMessage: 'Die App ist noch nicht mit OneDrive verbunden.' }
  const [{ table }, pending, drafts] = await Promise.all([load(env), listValues<Pending>(env, 'pending:'), listValues<string[]>(env, 'draft:')])
  return {
    connected: true,
    sheet: table.sheet,
    headers: table.headers,
    titleCol: titleColumn(table),
    names: names(env),
    topics: table.topics.map((t) => toDTO(t, pending.get(t.key), drafts.get(t.key))),
  }
}

function effective(table: TopicTable, pending: Map<string, Pending>, key: string) {
  const t = table.topics.find((x) => x.key === key)
  if (!t) throw new HttpError(404, 'Dieses Thema gibt es in der Excel-Tabelle nicht mehr. Bitte Liste neu laden.')
  const p = pending.get(key)
  return { ...t, name: p?.name ?? t.name, refs: p?.refs ?? t.refs }
}

async function api(request: Request, env: Env, path: string): Promise<Response> {
  if (env.APP_CODE && request.headers.get('X-App-Code') !== env.APP_CODE) throw new HttpError(401, 'Zugangscode fehlt oder ist falsch.')
  const known = names(env)

  if (path === '/api/state' && request.method === 'GET') return json(await getState(env))

  if (path === '/api/dev/upload' && request.method === 'POST' && env.DEV_MODE === '1') {
    await env.DATA.put('dev:xlsx', await request.arrayBuffer())
    await env.DATA.put('dev:etag', String(Date.now()))
    return json({ ok: true })
  }
  if (path === '/api/dev/download' && env.DEV_MODE === '1') {
    return new Response(await env.DATA.get('dev:xlsx', 'arrayBuffer'))
  }

  if (request.method !== 'POST') throw new HttpError(404, 'Unbekannte Anfrage')
  const body = (await request.json()) as { key?: string; name?: string; refs?: string[] }
  const key = String(body.key ?? '')
  const name = known.find((n) => sameName(n, String(body.name ?? '')))
  if (!key) throw new HttpError(400, 'Thema fehlt')
  if (!name) throw new HttpError(400, 'Unbekannter Name')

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
