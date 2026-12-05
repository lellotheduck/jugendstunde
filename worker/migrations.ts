/** Einmalige Datenänderungen an der gespeicherten Tabelle */
import { readSheet, writeCells } from './xlsx'
import { extractTopics, NAME_COL } from './topics'

/** Themen mit Bibelstellen, aber ohne Namen in G: dort "Admin" eintragen (schon erledigt) */
export function fillAdmin(bytes: Uint8Array, sheetName?: string): { bytes: Uint8Array; count: number } {
  const sheet = readSheet(bytes, sheetName)
  const table = extractTopics(sheet.name, sheet.rows)
  const updates = table.topics.filter((t) => t.refs && !t.name).map((t) => ({ row: t.row, col: NAME_COL, value: 'Admin' }))
  if (!updates.length) return { bytes, count: 0 }
  return { bytes: writeCells(bytes, sheet.path, updates), count: updates.length }
}
