/**
 * Themen aus dem Tabellenblatt lesen.
 * A–F beschreiben das Thema, G = wer nachhört, H = Bibelstellen, ab I weitere Infos (z. B. Bemerkung).
 */
import type { Cell } from './xlsx'

export const INFO_COLS = 6 // A–F
export const NAME_COL = 6 // G
export const REFS_COL = 7 // H
export const EXTRA_FROM = 8 // I …

export interface Topic {
  key: string
  row: number
  /** A–F */
  cells: string[]
  /** I … */
  extra: string[]
  name: string
  refs: string
}
export interface TopicTable {
  sheet: string
  headerRow: number | null
  /** alle Überschriften ab A */
  headers: string[]
  topics: Topic[]
  /** Art der Werte in A–F (meistens) */
  colKinds: Cell['kind'][]
  /** erste freie Zeile nach dem letzten Thema */
  nextRow: number
}

/** kurzer, stabiler Schlüssel aus dem Inhalt von A–F (bleibt gleich, wenn Zeilen verrutschen) */
export function hashKey(s: string): string {
  let h1 = 0x811c9dc5
  let h2 = 0x12345678
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 0x01000193)
    h2 = Math.imul(h2 ^ c, 0x5bd1e995) ^ (h2 >>> 13)
  }
  return (h1 >>> 0).toString(36) + (h2 >>> 0).toString(36)
}

const filled = (cells: Cell[], from: number, to: number) => cells.slice(from, to).filter((c) => c && c.kind !== 'empty')
export const infoKey = (cells: string[]) => cells.map((c) => c.trim().replace(/\s+/g, ' ')).join('␟')

export function extractTopics(sheetName: string, rows: Map<number, Cell[]>): TopicTable {
  const rowNums = [...rows.keys()].sort((a, b) => a - b)
  const info = (r: number) => filled(rows.get(r) ?? [], 0, INFO_COLS)

  // Kopfzeile: erste Zeile mit mindestens zwei Einträgen in A–F, nur Text, und danach kommen noch Zeilen
  let headerRow: number | null = null
  const firstMulti = rowNums.find((r) => info(r).length >= 2)
  if (firstMulti !== undefined) {
    const cells = info(firstMulti)
    const later = rowNums.filter((r) => r > firstMulti && info(r).length)
    const allText = cells.every((c) => c.kind === 'text')
    const gh = filled(rows.get(firstMulti) ?? [], NAME_COL, REFS_COL + 1)
    const looksHeader = gh.some((c) => /name|wer|bibel|stelle|vers|hör|hoer/i.test(c.text))
    if (later.length && (looksHeader || allText)) {
      const header = rows.get(firstMulti)!
      const nextAllText = info(later[0]).every((c) => c.kind === 'text')
      const words = /thema|titel|datum|redner|prediger|sprecher|nr|datei|teil|reihe|link|ort|uhrzeit|dauer|beschreibung|stunde|bezeichnung/i
      if (looksHeader || !nextAllText || header.slice(0, INFO_COLS).some((c) => c && words.test(c.text))) headerRow = firstMulti
    }
  }

  const header = headerRow ? rows.get(headerRow)! : []
  let width = Math.max(REFS_COL + 1, header.length)
  for (const r of rowNums) width = Math.max(width, rows.get(r)?.length ?? 0)
  const headers = Array.from({ length: width }, (_, i) => header[i]?.text.trim() ?? '')

  const topics: Topic[] = []
  const seen = new Map<string, number>()
  const kinds: Record<string, number>[] = Array.from({ length: INFO_COLS }, () => ({}))
  let last = headerRow ?? 0
  for (const r of rowNums) {
    if (headerRow ? r <= headerRow : false) continue
    const cells = rows.get(r) ?? []
    if (!info(r).length) continue
    last = r
    const texts = Array.from({ length: INFO_COLS }, (_, i) => cells[i]?.text.trim() ?? '')
    texts.forEach((_, i) => {
      const k = cells[i]?.kind ?? 'empty'
      if (k !== 'empty') kinds[i][k] = (kinds[i][k] ?? 0) + 1
    })
    const base = hashKey(infoKey(texts))
    const n = (seen.get(base) ?? 0) + 1
    seen.set(base, n)
    topics.push({
      key: n > 1 ? `${base}-${n}` : base,
      row: r,
      cells: texts,
      extra: Array.from({ length: Math.max(0, width - EXTRA_FROM) }, (_, i) => cells[EXTRA_FROM + i]?.text.trim() ?? ''),
      name: cells[NAME_COL]?.text.trim() ?? '',
      refs: cells[REFS_COL]?.text.trim() ?? '',
    })
  }
  const colKinds = kinds.map((k) => (Object.entries(k).sort((a, b) => b[1] - a[1])[0]?.[0] as Cell['kind']) ?? 'text')
  return { sheet: sheetName, headerRow, headers, topics, colKinds, nextRow: last + 1 }
}

/** Namen vergleichen (Groß-/Kleinschreibung, Leerzeichen, ü/ue) */
export const sameName = (a: string, b: string) => {
  const k = (s: string) =>
    s
      .toLowerCase()
      .replace(/ü/g, 'ue')
      .replace(/ö/g, 'oe')
      .replace(/ä/g, 'ae')
      .replace(/ß/g, 'ss')
      .replace(/[\s\-_.]+/g, ' ')
      .trim()
  return k(a) === k(b)
}
