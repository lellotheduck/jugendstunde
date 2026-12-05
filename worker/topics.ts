/** Themen aus dem Tabellenblatt lesen: Spalten A–F beschreiben das Thema, G = Name, H = Bibelstellen */
import type { Cell, Sheet } from './xlsx'

export const INFO_COLS = 6 // A–F
export const NAME_COL = 6 // G
export const REFS_COL = 7 // H

export interface Topic {
  key: string
  row: number
  cells: string[]
  name: string
  refs: string
}
export interface TopicTable {
  sheet: string
  headerRow: number | null
  headers: string[]
  topics: Topic[]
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

export function extractTopics(sheet: Sheet): TopicTable {
  const rowNums = [...sheet.rows.keys()].sort((a, b) => a - b)
  const info = (r: number) => filled(sheet.rows.get(r) ?? [], 0, INFO_COLS)

  // Kopfzeile: erste Zeile mit mindestens zwei Einträgen in A–F, nur Text, und danach kommen noch Zeilen
  let headerRow: number | null = null
  const firstMulti = rowNums.find((r) => info(r).length >= 2)
  if (firstMulti !== undefined) {
    const cells = info(firstMulti)
    const later = rowNums.filter((r) => r > firstMulti && info(r).length)
    const allText = cells.every((c) => c.kind === 'text')
    const gh = filled(sheet.rows.get(firstMulti) ?? [], NAME_COL, REFS_COL + 1)
    const looksHeader = gh.some((c) => /name|wer|bibel|stelle|vers|hör|hoer/i.test(c.text))
    if (later.length && (looksHeader || allText)) {
      // wenn auch die nächste Zeile reiner Text ist, entscheidet ein Kopf-Begriff
      const header = sheet.rows.get(firstMulti)!
      const next = sheet.rows.get(later[0])!
      const nextAllText = info(later[0]).every((c) => c.kind === 'text')
      const words = /thema|titel|datum|redner|prediger|sprecher|nr|datei|teil|reihe|link|ort|uhrzeit|dauer|beschreibung|stunde/i
      if (looksHeader || !nextAllText || header.slice(0, INFO_COLS).some((c) => c && words.test(c.text)) || next.length === 0)
        headerRow = firstMulti
    }
  }

  const header = headerRow ? sheet.rows.get(headerRow)! : []
  const headers = Array.from({ length: REFS_COL + 1 }, (_, i) => header[i]?.text.trim() ?? '')

  const topics: Topic[] = []
  const seen = new Map<string, number>()
  for (const r of rowNums) {
    if (headerRow ? r <= headerRow : false) continue
    const cells = sheet.rows.get(r) ?? []
    if (!info(r).length) continue
    // Titelzeilen über der Kopfzeile ignorieren (nur ohne Kopfzeile relevant)
    const texts = Array.from({ length: INFO_COLS }, (_, i) => cells[i]?.text.trim() ?? '')
    const base = hashKey(texts.join('␟'))
    const n = (seen.get(base) ?? 0) + 1
    seen.set(base, n)
    topics.push({
      key: n > 1 ? `${base}-${n}` : base,
      row: r,
      cells: texts,
      name: cells[NAME_COL]?.text.trim() ?? '',
      refs: cells[REFS_COL]?.text.trim() ?? '',
    })
  }
  return { sheet: sheet.name, headerRow, headers, topics }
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
