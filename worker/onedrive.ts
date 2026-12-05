/**
 * Zugriff auf die Excel-Datei in OneDrive über Microsoft Graph.
 * Einmalig meldet sich der Besitzer der Datei unter /auth/login an; das Refresh-Token liegt danach im KV-Speicher.
 */
import type { Env } from './env'

export const SCOPES = 'offline_access Files.ReadWrite'
const GRAPH = 'https://graph.microsoft.com/v1.0'

export class SetupError extends Error {}

const tenant = (env: Env) => env.MS_TENANT || 'consumers'
export const authBase = (env: Env) => `https://login.microsoftonline.com/${tenant(env)}/oauth2/v2.0`

export function redirectUri(env: Env, request: Request) {
  return env.PUBLIC_URL ? env.PUBLIC_URL.replace(/\/+$/, '') + '/auth/callback' : new URL('/auth/callback', request.url).toString()
}

export async function exchangeToken(env: Env, params: Record<string, string>) {
  if (!env.MS_CLIENT_ID || !env.MS_CLIENT_SECRET) throw new SetupError('MS_CLIENT_ID / MS_CLIENT_SECRET fehlen in den Cloudflare-Einstellungen.')
  const res = await fetch(`${authBase(env)}/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env.MS_CLIENT_ID, client_secret: env.MS_CLIENT_SECRET, scope: SCOPES, ...params }),
  })
  const data = (await res.json()) as { access_token?: string; refresh_token?: string; expires_in?: number; error?: string; error_description?: string }
  if (!res.ok || !data.access_token) throw new SetupError(`Anmeldung bei Microsoft fehlgeschlagen: ${data.error_description || data.error || res.status}`)
  if (data.refresh_token) await env.DATA.put('ms:refresh', data.refresh_token)
  await env.DATA.put('ms:access', JSON.stringify({ token: data.access_token, exp: Date.now() + (data.expires_in ?? 3600) * 1000 - 120000 }), {
    expirationTtl: Math.max(60, (data.expires_in ?? 3600) - 60),
  })
  return data.access_token
}

async function accessToken(env: Env): Promise<string> {
  const cached = await env.DATA.get<{ token: string; exp: number }>('ms:access', 'json')
  if (cached && cached.exp > Date.now()) return cached.token
  const refresh = await env.DATA.get('ms:refresh')
  if (!refresh) throw new SetupError('Die App ist noch nicht mit OneDrive verbunden.')
  return exchangeToken(env, { grant_type: 'refresh_token', refresh_token: refresh })
}

async function graph(env: Env, path: string, init: RequestInit = {}): Promise<Response> {
  const token = await accessToken(env)
  const headers = new Headers(init.headers)
  headers.set('Authorization', `Bearer ${token}`)
  return fetch(path.startsWith('http') ? path : GRAPH + path, { ...init, headers })
}

/** Freigabelink → driveId/itemId (wird gemerkt) */
async function item(env: Env): Promise<{ drive: string; id: string }> {
  const share = (env.EXCEL_SHARE_URL || '').trim()
  if (!share) throw new SetupError('EXCEL_SHARE_URL (Link zur Excel-Datei) fehlt.')
  const cacheKey = 'ms:item:' + share
  const cached = await env.DATA.get<{ drive: string; id: string }>(cacheKey, 'json')
  if (cached) return cached
  const enc = 'u!' + btoa(share).replace(/=+$/, '').replace(/\//g, '_').replace(/\+/g, '-')
  const res = await graph(env, `/shares/${enc}/driveItem?$select=id,name,parentReference`)
  if (!res.ok) throw new Error(`Excel-Datei über den Link nicht gefunden (${res.status}): ${await res.text()}`)
  const d = (await res.json()) as { id: string; parentReference: { driveId: string } }
  const out = { drive: d.parentReference.driveId, id: d.id }
  await env.DATA.put(cacheKey, JSON.stringify(out))
  return out
}

export interface FileStore {
  load(): Promise<{ bytes: Uint8Array; etag: string }>
  /** 'ok' | 'conflict' (inzwischen geändert) | 'locked' (gerade gesperrt, später erneut) */
  save(bytes: Uint8Array, etag: string): Promise<'ok' | 'conflict' | 'locked'>
}

export function oneDrive(env: Env): FileStore {
  return {
    async load() {
      const it = await item(env)
      const meta = await graph(env, `/drives/${it.drive}/items/${it.id}?$select=eTag,name,size`)
      if (!meta.ok) throw new Error(`Excel-Datei nicht lesbar (${meta.status}): ${await meta.text()}`)
      const m = (await meta.json()) as { eTag: string }
      const res = await graph(env, `/drives/${it.drive}/items/${it.id}/content`)
      if (!res.ok) throw new Error(`Excel-Datei konnte nicht geladen werden (${res.status})`)
      return { bytes: new Uint8Array(await res.arrayBuffer()), etag: m.eTag }
    },
    async save(bytes, etag) {
      const it = await item(env)
      const res = await graph(env, `/drives/${it.drive}/items/${it.id}/content`, {
        method: 'PUT',
        headers: { 'If-Match': etag, 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
        body: bytes,
      })
      if (res.ok) return 'ok'
      if (res.status === 412 || res.status === 409) return 'conflict'
      if (res.status === 423 || res.status === 429 || res.status >= 500) return 'locked'
      throw new Error(`Speichern in OneDrive fehlgeschlagen (${res.status}): ${await res.text()}`)
    },
  }
}

/** Zum lokalen Ausprobieren ohne Microsoft-Konto: Datei liegt im KV unter "dev:xlsx" */
export function devStore(env: Env): FileStore {
  return {
    async load() {
      const buf = await env.DATA.get('dev:xlsx', 'arrayBuffer')
      if (!buf) throw new SetupError('Testmodus: noch keine Excel-Datei hochgeladen (POST /api/dev/upload).')
      return { bytes: new Uint8Array(buf), etag: (await env.DATA.get('dev:etag')) ?? '0' }
    },
    async save(bytes, etag) {
      if (((await env.DATA.get('dev:etag')) ?? '0') !== etag) return 'conflict'
      await env.DATA.put('dev:xlsx', bytes)
      await env.DATA.put('dev:etag', String(Date.now()))
      return 'ok'
    },
  }
}

export const isConnected = async (env: Env) => env.DEV_MODE === '1' || !!(await env.DATA.get('ms:refresh'))
