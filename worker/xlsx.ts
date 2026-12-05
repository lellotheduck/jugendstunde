/**
 * Minimaler XLSX-Leser/-Schreiber.
 * Gelesen werden die Werte eines Tabellenblatts; geschrieben werden einzelne Zellen direkt im
 * Blatt-XML – alles andere (Formatierung, Spaltenbreiten, weitere Blätter …) bleibt unverändert.
 */
import { unzipSync, zipSync, strFromU8, strToU8, type Zippable } from 'fflate'

export type CellKind = 'empty' | 'text' | 'number' | 'date' | 'bool'
export interface Cell {
  text: string
  kind: CellKind
}
export interface Sheet {
  name: string
  path: string
  /** Zeilennummer (1-basiert) → Zellen ab Spalte A */
  rows: Map<number, Cell[]>
}

const EMPTY: Cell = { text: '', kind: 'empty' }

export const colIndex = (letters: string) => [...letters.toUpperCase()].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1
export const colName = (i: number): string => (i < 26 ? String.fromCharCode(65 + i) : colName(Math.floor(i / 26) - 1) + colName(i % 26))

export function decodeXml(s: string): string {
  return s
    .replace(/&(lt|gt|amp|quot|apos|#x[0-9a-f]+|#\d+);/gi, (_, e: string) => {
      const l = e.toLowerCase()
      if (l === 'lt') return '<'
      if (l === 'gt') return '>'
      if (l === 'amp') return '&'
      if (l === 'quot') return '"'
      if (l === 'apos') return "'"
      return String.fromCodePoint(l[1] === 'x' ? parseInt(l.slice(2), 16) : parseInt(l.slice(1), 10))
    })
    .replace(/_x([0-9A-F]{4})_/gi, (_, h: string) => String.fromCharCode(parseInt(h, 16)))
}
export const encodeXml = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    // in XML 1.0 nicht erlaubte Steuerzeichen entfernen (Tab/Zeilenumbruch bleiben)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')

const attr = (tag: string, name: string) => {
  const m = tag.match(new RegExp(`\\s${name}="([^"]*)"`))
  return m ? decodeXml(m[1]) : undefined
}
/** Text aus <si>/<is>: alle <t>, aber ohne phonetische Hinweise <rPh> */
const richText = (xml: string) =>
  [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>|<t\b[^>]*\/>/g)]
    .map((m) => decodeXml(m[1] ?? ''))
    .join('')

function sheetTarget(files: Record<string, Uint8Array>, sheetName?: string): { name: string; path: string } {
  const wb = strFromU8(files['xl/workbook.xml'])
  const sheets = [...wb.matchAll(/<sheet\b[^>]*>/g)].map((m) => ({
    name: attr(m[0], 'name') ?? '',
    rid: attr(m[0], 'r:id') ?? attr(m[0], '[a-zA-Z0-9]+:id') ?? '',
    hidden: /state="(hidden|veryHidden)"/.test(m[0]),
  }))
  if (!sheets.length) throw new Error('Die Excel-Datei enthält kein Tabellenblatt.')
  const wanted = sheetName?.trim().toLowerCase()
  const sheet = wanted ? sheets.find((s) => s.name.trim().toLowerCase() === wanted) : sheets.find((s) => !s.hidden) ?? sheets[0]
  if (!sheet) throw new Error(`Tabellenblatt „${sheetName}“ nicht gefunden (vorhanden: ${sheets.map((s) => s.name).join(', ')}).`)
  const rels = strFromU8(files['xl/_rels/workbook.xml.rels'])
  const rel = [...rels.matchAll(/<Relationship\b[^>]*>/g)].map((m) => m[0]).find((r) => attr(r, 'Id') === sheet.rid)
  let target = rel ? attr(rel, 'Target') ?? '' : ''
  if (!target) throw new Error('Tabellenblatt in der Excel-Datei nicht gefunden.')
  target = target.startsWith('/') ? target.slice(1) : 'xl/' + target.replace(/^\.\//, '')
  return { name: sheet.name, path: target }
}

const BUILTIN_DATE = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 30, 36, 45, 46, 47, 50, 57])
function dateStyles(files: Record<string, Uint8Array>): Set<number> {
  const out = new Set<number>()
  const f = files['xl/styles.xml']
  if (!f) return out
  const xml = strFromU8(f)
  const custom = new Map<number, string>()
  for (const m of xml.matchAll(/<numFmt\b[^>]*>/g)) custom.set(Number(attr(m[0], 'numFmtId')), attr(m[0], 'formatCode') ?? '')
  const isDateCode = (code: string) => {
    const c = code.replace(/"[^"]*"/g, '').replace(/\[[^\]]*\]/g, '').replace(/\\./g, '')
    return /[dmyhs]/i.test(c) && !/^[#0.,%\s]*$/.test(c)
  }
  const xfs = xml.match(/<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/)
  if (!xfs) return out
  ;[...xfs[1].matchAll(/<xf\b[^>]*>/g)].forEach((m, i) => {
    const id = Number(attr(m[0], 'numFmtId') ?? 0)
    if (BUILTIN_DATE.has(id) || (custom.has(id) && isDateCode(custom.get(id)!))) out.add(i)
  })
  return out
}

/** Excel-Datumszahl → "TT.MM.JJJJ" */
export function excelDate(serial: number): string {
  const d = new Date(Math.round((serial - 25569) * 86400000))
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getUTCDate())}.${p(d.getUTCMonth() + 1)}.${d.getUTCFullYear()}`
}

export function readSheet(bytes: Uint8Array, sheetName?: string): Sheet {
  const files = unzipSync(bytes)
  const { name, path } = sheetTarget(files, sheetName)
  const shared: string[] = []
  if (files['xl/sharedStrings.xml'])
    for (const m of strFromU8(files['xl/sharedStrings.xml']).matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>|<si\b[^>]*\/>/g))
      shared.push(richText(m[1] ?? ''))
  const dates = dateStyles(files)
  const xml = strFromU8(files[path])
  const rows = new Map<number, Cell[]>()
  let autoRow = 0
  for (const rm of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const r = Number(attr(rm[0], 'r') ?? autoRow + 1)
    autoRow = r
    const cells: Cell[] = []
    let autoCol = -1
    for (const cm of (rm[2] ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = attr(cm[0].slice(0, cm[0].indexOf('>') + 1), 'r')
      const col = ref ? colIndex(ref.replace(/\d+/g, '')) : autoCol + 1
      autoCol = col
      const head = cm[0].slice(0, cm[0].indexOf('>') + 1)
      const t = attr(head, 't')
      const s = Number(attr(head, 's') ?? 0)
      const body = cm[2] ?? ''
      const v = body.match(/<v\b[^>]*>([\s\S]*?)<\/v>/)?.[1]
      let cell: Cell = EMPTY
      if (t === 's' && v !== undefined) cell = { text: shared[Number(v)] ?? '', kind: 'text' }
      else if (t === 'inlineStr') cell = { text: richText(body.match(/<is\b[^>]*>([\s\S]*?)<\/is>/)?.[1] ?? ''), kind: 'text' }
      else if (t === 'str' || t === 'e') cell = { text: decodeXml(v ?? ''), kind: 'text' }
      else if (t === 'b') cell = { text: v === '1' ? 'WAHR' : 'FALSCH', kind: 'bool' }
      else if (v !== undefined && v !== '') {
        const n = Number(v)
        if (dates.has(s) && Number.isFinite(n)) cell = { text: excelDate(n), kind: 'date' }
        else cell = { text: Number.isFinite(n) ? String(Math.round(n * 1e9) / 1e9).replace('.', ',') : v, kind: 'number' }
      }
      if (cell.kind === 'text' && !cell.text.trim()) cell = EMPTY
      while (cells.length < col) cells.push(EMPTY)
      cells[col] = cell
    }
    rows.set(r, cells)
  }
  return { name, path, rows }
}

export interface CellUpdate {
  row: number
  col: number
  value: string
  /** 'date': value als JJJJ-MM-TT, 'number': Zahl, sonst Text */
  type?: 'text' | 'date' | 'number'
  /** erwarteter Inhalt von A–F in dieser Zeile (nur für Google; hier sichert das eTag ab) */
  check?: string[]
}

/** "JJJJ-MM-TT" → Excel-Datumszahl */
export const dateSerial = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number)
  return Date.UTC(y, m - 1, d) / 86400000 + 25569
}

/** Zellen setzen (Text, leer = Zelle leeren) und die geänderte Datei zurückgeben */
export function writeCells(bytes: Uint8Array, sheetPath: string, updates: CellUpdate[]): Uint8Array {
  const files = unzipSync(bytes)
  let xml = strFromU8(files[sheetPath])
  const sdStart = xml.search(/<sheetData\b/)
  if (sdStart < 0) throw new Error('Tabellenblatt ohne Daten')
  const selfClosing = /<sheetData\b[^>]*\/>/.exec(xml)
  if (selfClosing && selfClosing.index === sdStart) xml = xml.replace(selfClosing[0], '<sheetData></sheetData>')
  const open = xml.indexOf('>', xml.search(/<sheetData\b/)) + 1
  const close = xml.indexOf('</sheetData>')
  const before = xml.slice(0, open)
  const after = xml.slice(close)

  type Row = { r: number; head: string; cells: { col: number; xml: string }[] }
  const rows: Row[] = []
  let autoRow = 0
  for (const rm of xml.slice(open, close).matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const head = `<row${rm[1]}>`
    const r = Number(attr(head, 'r') ?? autoRow + 1)
    autoRow = r
    const cells: Row['cells'] = []
    let autoCol = -1
    for (const cm of (rm[2] ?? '').matchAll(/<c\b[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g)) {
      const h = cm[0].slice(0, cm[0].indexOf('>') + 1)
      const ref = attr(h, 'r')
      const col = ref ? colIndex(ref.replace(/\d+/g, '')) : autoCol + 1
      autoCol = col
      cells.push({ col, xml: ref ? cm[0] : cm[0].replace(/^<c\b/, `<c r="${colName(col)}${r}"`) })
    }
    rows.push({ r, head: attr(head, 'r') ? head : head.replace(/^<row\b/, `<row r="${r}"`), cells })
  }

  /** Format für neue Zellen: gleiche Spalte in der nächsten Zeile darüber */
  const styleAbove = (r: number, col: number) => {
    for (let i = rows.length - 1; i >= 0; i--) {
      if (rows[i].r >= r) continue
      const c = rows[i].cells.find((x) => x.col === col)
      if (c) return attr(c.xml.slice(0, c.xml.indexOf('>') + 1), 's')
    }
    return undefined
  }

  for (const u of updates) {
    let row = rows.find((x) => x.r === u.row)
    if (!row) {
      row = { r: u.row, head: `<row r="${u.row}">`, cells: [] }
      rows.push(row)
      rows.sort((a, b) => a.r - b.r)
    }
    const existing = row.cells.find((c) => c.col === u.col)
    const s = existing ? attr(existing.xml.slice(0, existing.xml.indexOf('>') + 1), 's') : styleAbove(u.row, u.col)
    const ref = `${colName(u.col)}${u.row}`
    const sAttr = s !== undefined ? ` s="${s}"` : ''
    const cellXml = !u.value
      ? `<c r="${ref}"${sAttr}/>`
      : u.type === 'date'
        ? `<c r="${ref}"${sAttr}><v>${dateSerial(u.value)}</v></c>`
        : u.type === 'number' && Number.isFinite(Number(u.value.replace(',', '.')))
          ? `<c r="${ref}"${sAttr}><v>${Number(u.value.replace(',', '.'))}</v></c>`
          : `<c r="${ref}"${sAttr} t="inlineStr"><is><t xml:space="preserve">${encodeXml(u.value)}</t></is></c>`
    if (existing) existing.xml = cellXml
    else {
      row.cells.push({ col: u.col, xml: cellXml })
      row.cells.sort((a, b) => a.col - b.col)
    }
    // "spans" würde sonst evtl. nicht mehr passen – Excel braucht es nicht
    row.head = row.head.replace(/\sspans="[^"]*"/, '')
  }

  const body = rows.map((r) => (r.cells.length ? `${r.head}${r.cells.map((c) => c.xml).join('')}</row>` : r.head.replace(/>$/, '/>'))).join('')
  xml = before + body + after

  // Bereichsangabe erweitern, falls jetzt weiter rechts/unten geschrieben wurde
  const maxCol = Math.max(...updates.map((u) => u.col))
  const maxRow = Math.max(...updates.map((u) => u.row))
  xml = xml.replace(/<dimension\s+ref="([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?"\s*\/>/, (m, c1, r1, c2, r2) => {
    const endCol = Math.max(colIndex(c2 ?? c1), maxCol)
    const endRow = Math.max(Number(r2 ?? r1), maxRow)
    return `<dimension ref="${c1}${r1}:${colName(endCol)}${endRow}"/>`
  })

  // Excel-Tabellen (Als Tabelle formatiert) um neu angehängte Zeilen erweitern
  const changed: Record<string, Uint8Array> = { [sheetPath]: strToU8(xml) }
  for (const name of Object.keys(files)) {
    if (!/^xl\/tables\/[^/]+\.xml$/.test(name)) continue
    const t = strFromU8(files[name])
    const m = t.match(/<table\b[^>]*\sref="([A-Z]+)(\d+):([A-Z]+)(\d+)"/)
    if (!m) continue
    let end = Number(m[4])
    const rowsAdded = [...new Set(updates.map((u) => u.row))].sort((a, b) => a - b)
    for (const r of rowsAdded) if (r === end + 1) end = r
    if (end === Number(m[4])) continue
    const from = `${m[1]}${m[2]}:${m[3]}${m[4]}`
    changed[name] = strToU8(t.split(`ref="${from}"`).join(`ref="${m[1]}${m[2]}:${m[3]}${end}"`))
  }

  const out: Zippable = {}
  for (const [name, data] of Object.entries(files)) out[name] = changed[name] ?? data
  return zipSync(out, { level: 6 })
}
