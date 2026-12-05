import { describe, expect, it } from 'vitest'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { readSheet, writeCells } from '../worker/xlsx'
import { extractTopics as fromRows } from '../worker/topics'
import { googleCell } from '../worker/cells'

const extractTopics = (s: ReturnType<typeof readSheet>) => fromRows(s.name, s.rows)

const file = new Uint8Array(readFileSync(new URL('./fixtures/beispiel.xlsx', import.meta.url)))

describe('Excel', () => {
  it('liest Themen, Kopfzeile und Datum', () => {
    const t = extractTopics(readSheet(file))
    expect(t.sheet).toBe('Jugendstunden 2026')
    expect(t.headerRow).toBe(1)
    expect(t.headers.slice(0, 3)).toEqual(['Nr.', 'Datum', 'Thema'])
    expect(t.topics).toHaveLength(5)
    expect(t.topics[0].cells).toEqual(['1', '09.01.2026', 'Gottes Liebe', 'Peter Beispiel', 'Grundlagen', 'JS-2026-01.mp3'])
    expect(t.topics[0]).toMatchObject({ name: 'Salome Töws', refs: 'Johannes 3,16; Römer 5,8' })
    expect(t.topics[2].cells[2]).toBe('Das Gebet <Teil 1>')
    expect(t.topics[4].cells[4]).toBe('')
  })

  it('schreibt G/H, ohne den Rest zu verändern', () => {
    const before = extractTopics(readSheet(file))
    const out = writeCells(file, readSheet(file).path, [
      { row: 4, col: 6, value: 'Leonell Dück' },
      { row: 4, col: 7, value: 'Psalm 23; 1. Korinther 13,4-7 & mehr' },
      { row: 3, col: 6, value: '' },
      { row: 9, col: 6, value: 'neue Zeile' },
      { row: 7, col: 1, value: '2026-03-01', type: 'date' },
      { row: 7, col: 0, value: '6', type: 'number' },
    ])
    const after = extractTopics(readSheet(out))
    expect(after.topics.find((t) => t.row === 4)).toMatchObject({ name: 'Leonell Dück', refs: 'Psalm 23; 1. Korinther 13,4-7 & mehr' })
    expect(after.topics.find((t) => t.row === 3)?.name).toBe('')
    expect(after.topics.map((t) => t.key).slice(0, 5)).toEqual(before.topics.map((t) => t.key))
    expect(after.topics.find((t) => t.row === 7)?.cells.slice(0, 2)).toEqual(['6', '01.03.2026'])
    expect(after.nextRow).toBe(8)
    mkdirSync(new URL('../.test-out/', import.meta.url), { recursive: true })
    writeFileSync(new URL('../.test-out/geschrieben.xlsx', import.meta.url), out)
  })
})

describe('Google-Werte', () => {
  it('erkennt Datum und Zahlen', () => {
    expect(googleCell('16.01.2026')).toEqual({ text: '16.01.2026', kind: 'date' })
    expect(googleCell('1/2/26')).toEqual({ text: '01.02.2026', kind: 'date' })
    expect(googleCell('12')).toMatchObject({ kind: 'number' })
    expect(googleCell('04 Einleitung')).toMatchObject({ kind: 'text' })
    expect(googleCell('  ')).toMatchObject({ kind: 'empty' })
  })
})

describe('Umstellung Admin', () => {
  it('trägt Admin nur bei Themen mit Bibelstellen ohne Namen ein', async () => {
    const { fillAdmin } = await import('../worker/migrations')
    const { readSheet, writeCells } = await import('../worker/xlsx')
    const s = readSheet(file)
    // Zeile 4: Bibelstellen ohne Namen; Zeile 2 hat Namen + Bibelstellen
    const prepared = writeCells(file, s.path, [{ row: 4, col: 7, value: 'Psalm 1' }])
    const r = fillAdmin(prepared)
    expect(r.count).toBe(1)
    const t = fromRows(readSheet(r.bytes).name, readSheet(r.bytes).rows).topics
    expect(t.find((x) => x.row === 4)?.name).toBe('Admin')
    expect(t.find((x) => x.row === 2)?.name).toBe('Salome Töws')
    expect(t.find((x) => x.row === 3)?.name).toBe('Elias Unger')
    expect(fillAdmin(r.bytes).count).toBe(0)
  })
})
