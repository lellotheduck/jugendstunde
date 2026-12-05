import { describe, expect, it } from 'vitest'
import { parseRefs, findBook, splitRefs } from '../src/shared/bible'

const t = (s: string) => parseRefs(s).refs.map((r) => r.text)

describe('Bibelstellen', () => {
  it.each([
    ['Joh 3,16', ['Johannes 3,16']],
    ['joh3:16', ['Johannes 3,16']],
    ['1kor 13 4-7', ['1. Korinther 13,4-7']],
    ['1Kor 13,4-7', ['1. Korinther 13,4-7']],
    ['1. Kor. 13:4–7', ['1. Korinther 13,4-7']],
    ['I Kor 13,4', ['1. Korinther 13,4']],
    ['Röm 8,28; 12,1-2', ['Römer 8,28', 'Römer 12,1-2']],
    ['Gen 1,1', ['1. Mose 1,1']],
    ['1Mo 1,1', ['1. Mose 1,1']],
    ['Ps 23', ['Psalm 23']],
    ['Mt 5,3ff', ['Matthäus 5,3ff']],
    ['Röm 3,23 und 6,23', ['Römer 3,23', 'Römer 6,23']],
    ['Röm 3,23, 6,23', ['Römer 3,23', 'Römer 6,23']],
    ['Joh 3,16 und 18', ['Johannes 3,16.18']],
    ['Roemer 1,16', ['Römer 1,16']],
    ['1 Korinter 10,31', ['1. Korinther 10,31']],
    ['Jokubus 1,1-12', ['Jakobus 1,1-12']],
    ['Phillipper 4,6', ['Philipper 4,6']],
    ['Johannes 6, 67-68', ['Johannes 6,67-68']],
    ['Jesaja 43,1-5a', ['Jesaja 43,1-5a']],
    ['Galater 5,22–23', ['Galater 5,22-23']],
    ['Mt 5,3 f.', ['Matthäus 5,3f']],
    ['Joh 3,16.18', ['Johannes 3,16.18']],
    ['Joh 3,16, 18', ['Johannes 3,16.18']],
    ['Joh 3,16-4,2', ['Johannes 3,16-4,2']],
    ['Apg 2, Offb 21,4', ['Apostelgeschichte 2', 'Offenbarung 21,4']],
    ['Joh 3,16 Röm 8,28', ['Johannes 3,16', 'Römer 8,28']],
    ['Jud 5', ['Judas 5']],
    ['Hiob 1,21', ['Hiob 1,21']],
    ['Ijob 1,21', ['Hiob 1,21']],
    ['1joh 1,9', ['1. Johannes 1,9']],
    ['hebr 11,1', ['Hebräer 11,1']],
    ['Spr 3,5-6', ['Sprüche 3,5-6']],
    ['Phil 4,13', ['Philipper 4,13']],
    ['Phlm 1', ['Philemon 1']],
    ['Jes 53,5\nJer 29,11', ['Jesaja 53,5', 'Jeremia 29,11']],
    ['Johannes 3,16', ['Johannes 3,16']],
    ['2. Mose 20,1-17', ['2. Mose 20,1-17']],
    ['Lk 15 11-32', ['Lukas 15,11-32']],
    ['Lk 15,11 bis 32', ['Lukas 15,11-32']],
  ])('%s', (input, out) => {
    if (out.length) expect(t(input)).toEqual(out)
    else expect(parseRefs(input).errors.length).toBeGreaterThan(0)
  })

  it('meldet falsche Kapitel', () => {
    expect(parseRefs('Joh 30,1').errors[0]).toMatch(/21 Kapitel/)
  })
  it('meldet unbekannte Bücher', () => {
    expect(parseRefs('Xyz 3,1').errors.length).toBe(1)
  })
  it('findet eindeutige Anfänge', () => {
    expect(findBook('Offenb')?.name).toBe('Offenbarung')
    expect(findBook('Jo')).toBeUndefined()
  })
  it('zerlegt Zellen', () => {
    expect(splitRefs('Johannes 3,16; Römer 8,28')).toEqual(['Johannes 3,16', 'Römer 8,28'])
  })
})
