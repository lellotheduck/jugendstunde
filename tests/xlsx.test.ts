import { describe, expect, it } from 'vitest'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { readSheet, writeCells } from '../worker/xlsx'
import { extractTopics } from '../worker/topics'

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
    ])
    const after = extractTopics(readSheet(out))
    expect(after.topics.find((t) => t.row === 4)).toMatchObject({ name: 'Leonell Dück', refs: 'Psalm 23; 1. Korinther 13,4-7 & mehr' })
    expect(after.topics.find((t) => t.row === 3)?.name).toBe('')
    expect(after.topics.map((t) => t.key).slice(0, 5)).toEqual(before.topics.map((t) => t.key))
    mkdirSync(new URL('../.test-out/', import.meta.url), { recursive: true })
    writeFileSync(new URL('../.test-out/geschrieben.xlsx', import.meta.url), out)
  })
})
