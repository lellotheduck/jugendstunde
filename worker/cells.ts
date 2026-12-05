import type { Cell } from './xlsx'

/** Text aus Google (Anzeigewerte) → Zelle mit Art */
export function googleCell(v: unknown): Cell {
  const text = String(v ?? '').trim()
  if (!text) return { text: '', kind: 'empty' }
  let m = text.match(/^(\d{1,2})[./](\d{1,2})[./](\d{2,4})$/)
  if (m) {
    const y = m[3].length === 2 ? '20' + m[3] : m[3]
    return { text: `${m[1].padStart(2, '0')}.${m[2].padStart(2, '0')}.${y}`, kind: 'date' }
  }
  m = text.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (m) return { text: `${m[3]}.${m[2]}.${m[1]}`, kind: 'date' }
  if (/^-?\d+(?:[.,]\d+)?$/.test(text)) return { text, kind: 'number' }
  return { text, kind: 'text' }
}
