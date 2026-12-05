/**
 * Die Tabelle direkt in Cloudflare (ohne Google/OneDrive):
 * Ein Durable Object hält die Excel-Datei. Alle Anfragen laufen nacheinander durch dieses eine Objekt,
 * dadurch gehen auch gleichzeitige Einträge nicht verloren.
 * Beim allerersten Start wird worker/seed/Themen_2026.xlsx übernommen.
 */
import { DurableObject } from 'cloudflare:workers'
import seed from './seed/Themen_2026.xlsx'
import type { Env } from './env'
import type { FileStore } from './onedrive'
import { fillAdmin } from './migrations'

export class SheetStore extends DurableObject<Env> {
  private async current(): Promise<{ bytes: Uint8Array; etag: string }> {
    let bytes = await this.ctx.storage.get<Uint8Array>('xlsx')
    let etag = await this.ctx.storage.get<string>('etag')
    if (!bytes) {
      bytes = new Uint8Array(seed)
      etag = 'seed'
      await this.ctx.storage.put({ xlsx: bytes, etag })
    }
    // einmalig: Themen, bei denen schon Bibelstellen stehen, als erledigt von "Admin" markieren
    if (!(await this.ctx.storage.get('migr:admin-v1'))) {
      const r = fillAdmin(bytes, this.env.SHEET_NAME)
      if (r.count) {
        bytes = r.bytes
        etag = 'm1' + Date.now().toString(36)
        await this.ctx.storage.put({ xlsx: bytes, etag })
      }
      await this.ctx.storage.put('migr:admin-v1', r.count || -1)
    }
    return { bytes, etag: etag ?? '0' }
  }

  async load() {
    return this.current()
  }

  async save(bytes: Uint8Array, etag: string): Promise<'ok' | 'conflict'> {
    const cur = await this.current()
    if (cur.etag !== etag) return 'conflict'
    await this.ctx.storage.put({ xlsx: bytes, etag: Date.now().toString(36) + Math.random().toString(36).slice(2, 6) })
    return 'ok'
  }

  /** komplette Tabelle ersetzen (Admin) */
  async replace(bytes: Uint8Array) {
    await this.ctx.storage.put({ xlsx: bytes, etag: 'up' + Date.now().toString(36) })
  }
}

export const sheetStub = (env: Env) => env.SHEET.get(env.SHEET.idFromName('tabelle'))

export function localStore(env: Env): FileStore {
  const stub = sheetStub(env)
  return {
    load: () => stub.load(),
    save: (bytes, etag) => stub.save(bytes, etag),
  }
}
