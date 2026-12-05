/**
 * Bibelstellen erkennen und einheitlich schreiben:
 * Bücher ausgeschrieben (Luther/Elberfelder-Namen), Kapitel und Vers mit Komma,
 * mehrere Stellen mit "; " getrennt – z. B. "joh3:16, 1kor 13 4-7" → "Johannes 3,16; 1. Korinther 13,4-7".
 */

export interface Book {
  name: string
  chapters: number
  aliases: string[]
}

// [Name, Kapitel, weitere Schreibweisen]
const RAW: [string, number, string[]][] = [
  ['1. Mose', 50, ['1mo', '1mos', '1mose', 'gen', 'genesis', 'gn']],
  ['2. Mose', 40, ['2mo', '2mos', '2mose', 'ex', 'exod', 'exodus']],
  ['3. Mose', 27, ['3mo', '3mos', '3mose', 'lev', 'levitikus', 'leviticus', 'lv']],
  ['4. Mose', 36, ['4mo', '4mos', '4mose', 'num', 'numeri', 'nm']],
  ['5. Mose', 34, ['5mo', '5mos', '5mose', 'dtn', 'deut', 'deuteronomium', 'dt']],
  ['Josua', 24, ['jos', 'jos']],
  ['Richter', 21, ['ri', 'richt']],
  ['Rut', 4, ['rt', 'ruth']],
  ['1. Samuel', 31, ['1sam', '1sa', '1sm']],
  ['2. Samuel', 24, ['2sam', '2sa', '2sm']],
  ['1. Könige', 22, ['1kön', '1kö', '1kon', '1kg', '1kgs', '1koenige', '1koen', '1koe']],
  ['2. Könige', 25, ['2kön', '2kö', '2kon', '2kg', '2kgs', '2koenige', '2koen', '2koe']],
  ['1. Chronik', 29, ['1chr', '1chron', '1ch', '1chronika']],
  ['2. Chronik', 36, ['2chr', '2chron', '2ch', '2chronika']],
  ['Esra', 10, ['esr']],
  ['Nehemia', 13, ['neh']],
  ['Esther', 10, ['est', 'ester']],
  ['Hiob', 42, ['hi', 'hiob', 'ijob', 'job']],
  ['Psalm', 150, ['ps', 'psa', 'psalmen', 'psalter']],
  ['Sprüche', 31, ['spr', 'sprueche', 'sprichwörter', 'sprichwoerter']],
  ['Prediger', 12, ['pred', 'prd', 'koh', 'kohelet', 'prediger salomo']],
  ['Hohelied', 8, ['hld', 'hl', 'hoheslied', 'hohes lied']],
  ['Jesaja', 66, ['jes']],
  ['Jeremia', 52, ['jer']],
  ['Klagelieder', 5, ['klgl', 'kla', 'klag', 'klagelied']],
  ['Hesekiel', 48, ['hes', 'ez', 'ezechiel', 'hesek']],
  ['Daniel', 12, ['dan', 'da', 'dn']],
  ['Hosea', 14, ['hos']],
  ['Joel', 4, ['joe', 'jl']],
  ['Amos', 9, ['am']],
  ['Obadja', 1, ['ob', 'obd', 'obad']],
  ['Jona', 4, ['jon', 'jonas']],
  ['Micha', 7, ['mi', 'mich']],
  ['Nahum', 3, ['nah', 'na']],
  ['Habakuk', 3, ['hab']],
  ['Zefanja', 3, ['zef', 'zeph', 'zephanja']],
  ['Haggai', 2, ['hag', 'hagg']],
  ['Sacharja', 14, ['sach', 'sacharia']],
  ['Maleachi', 3, ['mal']],
  ['Matthäus', 28, ['mt', 'mat', 'matth', 'matthaeus', 'matthaus']],
  ['Markus', 16, ['mk', 'mar', 'mark', 'mrk']],
  ['Lukas', 24, ['lk', 'luk']],
  ['Johannes', 21, ['joh', 'jh']],
  ['Apostelgeschichte', 28, ['apg', 'apostelgesch', 'apost']],
  ['Römer', 16, ['röm', 'rö', 'rom', 'roem', 'roemer', 'romer', 'rm']],
  ['1. Korinther', 16, ['1kor', '1ko', '1k']],
  ['2. Korinther', 13, ['2kor', '2ko', '2k']],
  ['Galater', 6, ['gal', 'ga']],
  ['Epheser', 6, ['eph', 'ep']],
  ['Philipper', 4, ['phil', 'php', 'phi']],
  ['Kolosser', 4, ['kol']],
  ['1. Thessalonicher', 5, ['1thess', '1thes', '1th']],
  ['2. Thessalonicher', 3, ['2thess', '2thes', '2th']],
  ['1. Timotheus', 6, ['1tim', '1ti']],
  ['2. Timotheus', 4, ['2tim', '2ti']],
  ['Titus', 3, ['tit']],
  ['Philemon', 1, ['phlm', 'phm', 'philem']],
  ['Hebräer', 13, ['hebr', 'heb', 'hbr', 'hebraeer', 'hebraer']],
  ['Jakobus', 5, ['jak', 'jk', 'jakob']],
  ['1. Petrus', 5, ['1petr', '1pet', '1pt', '1pe']],
  ['2. Petrus', 3, ['2petr', '2pet', '2pt', '2pe']],
  ['1. Johannes', 5, ['1joh', '1jo', '1jh']],
  ['2. Johannes', 1, ['2joh', '2jo', '2jh']],
  ['3. Johannes', 1, ['3joh', '3jo', '3jh']],
  ['Judas', 1, ['jud', 'jd']],
  ['Offenbarung', 22, ['offb', 'off', 'offbg', 'apk', 'apokalypse', 'offenb']],
]

export const BOOKS: Book[] = RAW.map(([name, chapters, aliases]) => ({ name, chapters, aliases }))

/** Schlüssel zum Vergleichen: klein, ohne Punkte/Leerzeichen, Umlaute vereinheitlicht, römische Zahlen → arabisch */
export function bookKey(s: string): string {
  let k = s
    .toLowerCase()
    .replace(/ä/g, 'a')
    .replace(/ö/g, 'o')
    .replace(/ü/g, 'u')
    .replace(/ß/g, 'ss')
    .trim()
  k = k.replace(/^(iii|ii|i)(?:\s+|\.\s*)(?=[a-z])/, (m) => String(m.replace(/[\s.]/g, '').length))
  k = k.replace(/^(erste|erster|zweite|zweiter|dritte|dritter)\s+/, (m) => (m.startsWith('erst') ? '1' : m.startsWith('zweit') ? '2' : '3'))
  return k.replace(/[\s.]/g, '')
}

const EXACT = new Map<string, Book>()
for (const b of BOOKS) {
  EXACT.set(bookKey(b.name), b)
  for (const a of b.aliases) EXACT.set(bookKey(a), b)
}

/** Buch aus einer Schreibweise finden (genau oder eindeutiger Anfang) */
export function findBook(text: string): Book | undefined {
  const k = bookKey(text)
  if (!k || !/[a-z]/.test(k)) return undefined
  const exact = EXACT.get(k)
  if (exact) return exact
  if (k.replace(/^\d/, '').length < 2) return undefined
  const hits = new Set<Book>()
  for (const [key, b] of EXACT) if (key.startsWith(k)) hits.add(b)
  if (hits.size === 1) return [...hits][0]
  if (hits.size) return undefined
  return fuzzyBook(k)
}

/** Tippfehler im ausgeschriebenen Namen verzeihen ("Korinter", "Jokubus", "Phillipper") */
function fuzzyBook(k: string): Book | undefined {
  const num = k.match(/^\d/)?.[0] ?? ''
  const word = k.slice(num.length)
  if (word.length < 5) return undefined
  const max = word.length >= 7 ? 2 : 1
  let best: Book | undefined
  let bestD = Infinity
  let tie = false
  for (const b of BOOKS) {
    const bk = bookKey(b.name)
    const bNum = bk.match(/^\d/)?.[0] ?? ''
    if (bNum !== num) continue
    const d = distance(word, bk.slice(bNum.length))
    if (d < bestD) [best, bestD, tie] = [b, d, false]
    else if (d === bestD) tie = true
  }
  return best && bestD <= max && !tie ? best : undefined
}

function distance(a: string, b: string): number {
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0]
    prev[0] = i
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j]
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1))
      diag = tmp
    }
  }
  return prev[b.length]
}

/** Vorschläge für die Eingabe (Buchanfang) */
export function suggestBooks(text: string, max = 6): Book[] {
  const k = bookKey(text)
  if (!k) return []
  const out: Book[] = []
  for (const b of BOOKS) {
    const keys = [bookKey(b.name), ...b.aliases.map(bookKey)]
    if (keys.some((x) => x.startsWith(k))) out.push(b)
    if (out.length >= max) break
  }
  return out
}

export interface ParsedRef {
  /** fertige Schreibweise, z. B. "Johannes 3,16-18" */
  text: string
  book: string
  chapter?: number
}
export interface ParseResult {
  refs: ParsedRef[]
  errors: string[]
}

const BOOK_RE = /(?:^|(?<=[\s,;(]))((?:[1-3]|i{1,3})\s*\.?\s*)?([a-zäöüß]{1,}\.?)(?=\s*\d|\s*$|\s*[;,])/gi

/** Kapitel/Vers-Teil vereinheitlichen: "3:16 - 18" → "3,16-18", "3,16,17" → "3,16.17" */
function normSpec(raw: string): string | null {
  let s = raw
    .toLowerCase()
    .replace(/[–—−]/g, '-')
    .replace(/\s*\bbis\b\s*/g, '-')
    .replace(/\bvers(e)?\b|\bv\.?(?=\s*\d)/g, '')
    .replace(/:/g, ',')
    .trim()
    .replace(/^(\d+)\s+(?=\d)/, '$1,')
    .replace(/\s+/g, '')
    .replace(/\.$/, '')
    .replace(/(\d)\+(\d)/g, '$1.$2')
    .replace(/&|und/g, '.')
  if (!s) return ''
  // "ff." / "f." am Ende
  s = s.replace(/f{1,2}\.?$/, (m) => m.replace('.', ''))
  // ab dem ersten Komma sind weitere Kommas Versaufzählungen – außer vor "Kapitel,Vers" nach einem Bindestrich
  const first = s.indexOf(',')
  if (first >= 0) {
    const head = s.slice(0, first + 1)
    let tail = s.slice(first + 1)
    tail = tail.replace(/,/g, (m, off: number) => (/-\d+$/.test(tail.slice(0, off)) ? ',' : '.'))
    s = head + tail
  }
  const ok = /^\d+(?:,\d+[a-c]?(?:f{1,2}|-\d+[a-c]?(?:,\d+[a-c]?)?)?(?:\.\d+[a-c]?(?:f{1,2}|-\d+[a-c]?)?)*)?(?:-\d+(?:,\d+[a-c]?)?)?$/
  return ok.test(s) ? s : null
}

/** Freitext mit einer oder mehreren Bibelstellen in die einheitliche Schreibweise bringen */
export function parseRefs(input: string): ParseResult {
  const refs: ParsedRef[] = []
  const errors: string[] = []
  let lastBook: Book | undefined
  let lastChapter: number | undefined

  const segments = input
    .replace(/[–—−]/g, '-')
    // "3,23 und 6,23" / "3,23, 6,23": neues Kapitel → eigene Stelle
    .replace(/(?:\s+und|,)\s+(?=\d+\s*[,:]\s*\d)/g, ';')
    .split(/[;\n|]+/)
    .map((s) => s.trim())
    .filter(Boolean)

  for (const seg of segments) {
    // Stellen innerhalb eines Abschnitts an jedem erkannten Buchnamen trennen
    const starts: { index: number; book: Book; len: number }[] = []
    for (const m of seg.matchAll(BOOK_RE)) {
      const book = findBook((m[1] ?? '') + m[2])
      if (book) starts.push({ index: m.index!, book, len: m[0].length })
    }
    const pieces: { book?: Book; spec: string }[] = []
    if (!starts.length || starts[0].index > 0) {
      const end = starts.length ? starts[0].index : seg.length
      pieces.push({ spec: seg.slice(0, end) })
    }
    starts.forEach((st, i) => {
      const end = i + 1 < starts.length ? starts[i + 1].index : seg.length
      pieces.push({ book: st.book, spec: seg.slice(st.index + st.len, end) })
    })

    for (const p of pieces) {
      const specRaw = p.spec.replace(/^[\s,]+|[\s,]+$/g, '')
      if (!p.book && !specRaw) continue
      const book = p.book ?? lastBook
      if (!book) {
        errors.push(`Buch nicht erkannt: „${(p.spec || seg).trim()}“`)
        continue
      }
      let spec = normSpec(specRaw)
      if (spec === null) {
        errors.push(`Kapitel/Vers nicht verstanden: „${seg.trim()}“`)
        continue
      }
      // nur Verse ohne Buch/Kapitel, z. B. "; V. 20" → im letzten Kapitel
      if (!p.book && /^v/i.test(specRaw.trim()) && lastChapter && spec && !spec.includes(',')) spec = `${lastChapter},${spec}`
      const chapter = spec ? parseInt(spec, 10) : undefined
      const oneChapterVerse = book.chapters === 1 && !!spec && !spec.includes(',')
      if (chapter !== undefined && !oneChapterVerse && (chapter < 1 || chapter > book.chapters)) {
        errors.push(`${book.name} hat nur ${book.chapters} Kapitel: „${seg.trim()}“`)
        continue
      }
      // Bücher mit nur einem Kapitel: "Judas 5" → "Judas 5" (Vers) bleibt so stehen
      const text = spec ? `${book.name} ${spec}` : book.name
      if (!refs.some((r) => r.text === text)) refs.push({ text, book: book.name, chapter })
      lastBook = book
      lastChapter = chapter
    }
  }
  return { refs, errors }
}

/** Stellen für die Excel-Zelle zusammenfügen */
export const joinRefs = (refs: string[]) => refs.join('; ')

/** Inhalt einer Excel-Zelle wieder in einzelne Stellen zerlegen */
export function splitRefs(cell: string): string[] {
  const r = parseRefs(cell)
  if (!r.errors.length) return r.refs.map((x) => x.text)
  return cell
    .split(/[;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean)
}
