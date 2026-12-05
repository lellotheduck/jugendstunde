/**
 * Wo die Tabelle liegt:
 * - Google Tabelle (GOOGLE_SCRIPT_URL gesetzt): über das Apps-Script in google/Code.gs
 * - OneDrive-Excel (EXCEL_SHARE_URL + Microsoft-Anmeldung)
 * - Testmodus (DEV_MODE=1): Excel-Datei im KV
 */
import type { Env } from './env'
import { readSheet, writeCells, type Cell, type CellUpdate } from './xlsx'
import { devStore, oneDrive, SetupError, type FileStore } from './onedrive'

export type SaveOutcome = 'ok' | 'conflict' | 'locked'

export interface Backend {
  kind: 'google' | 'onedrive' | 'dev'
  load(): Promise<{ sheet: string; rows: Map<number, Cell[]>; version: string }>
  write(updates: CellUpdate[], version: string): Promise<SaveOutcome>
}

export const backendKind = (env: Env): Backend['kind'] =>
  env.GOOGLE_SCRIPT_URL ? 'google' : env.DEV_MODE === '1' ? 'dev' : 'onedrive'

export function backend(env: Env): Backend {
  const kind = backendKind(env)
  if (kind === 'google') return google(env)
  return xlsx(kind === 'dev' ? devStore(env) : oneDrive(env), env, kind)
}

function xlsx(store: FileStore, env: Env, kind: 'dev' | 'onedrive'): Backend {
  let cache: { bytes: Uint8Array; path: string } | undefined
  return {
    kind,
    async load() {
      const { bytes, etag } = await store.load()
      const sheet = readSheet(bytes, env.SHEET_NAME)
      cache = { bytes, path: sheet.path }
      return { sheet: sheet.name, rows: sheet.rows, version: etag }
    },
    async write(updates, version) {
      if (!cache) throw new Error('Tabelle nicht geladen')
      return store.save(writeCells(cache.bytes, cache.path, updates), version)
    },
  }
}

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

function google(env: Env): Backend {
  const url = env.GOOGLE_SCRIPT_URL!.trim()
  const token = env.GOOGLE_TOKEN ?? ''
  const parse = async (res: Response) => {
    const text = await res.text()
    try {
      return JSON.parse(text) as { error?: string; values?: unknown[][]; sheet?: string; ok?: boolean; conflict?: boolean; locked?: boolean }
    } catch {
      throw new SetupError(
        `Das Google-Skript antwortet nicht richtig (${res.status}). Ist es als Web-App mit Zugriff „Jeder“ bereitgestellt und stimmt GOOGLE_SCRIPT_URL?`,
      )
    }
  }
  return {
    kind: 'google',
    async load() {
      const res = await fetch(`${url}${url.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}`, { redirect: 'follow' })
      const data = await parse(res)
      if (data.error === 'token') throw new SetupError('GOOGLE_TOKEN stimmt nicht mit dem Passwort im Google-Skript überein.')
      if (data.error) throw new Error(`Google-Tabelle: ${data.error}`)
      const rows = new Map<number, Cell[]>()
      ;(data.values ?? []).forEach((row, i) => rows.set(i + 1, row.map(googleCell)))
      return { sheet: data.sheet ?? '', rows, version: '' }
    },
    async write(updates) {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ token, updates }),
        redirect: 'follow',
      })
      const data = await parse(res)
      if (data.error === 'token') throw new SetupError('GOOGLE_TOKEN stimmt nicht mit dem Passwort im Google-Skript überein.')
      if (data.error) throw new Error(`Google-Tabelle: ${data.error}`)
      if (data.conflict) return 'conflict'
      if (data.locked) return 'locked'
      return 'ok'
    },
  }
}
