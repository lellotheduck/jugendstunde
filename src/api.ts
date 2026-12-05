import type { SaveResult, StateDTO } from './shared/api'

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}

export const codeStore = {
  get: () => localStorage.getItem('js:code') ?? '',
  set: (c: string) => localStorage.setItem('js:code', c),
}

async function call<T>(path: string, body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'Content-Type': 'application/json', 'X-App-Code': codeStore.get() },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, 'Keine Verbindung zum Server. Bist du online?')
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string }
  if (!res.ok) throw new ApiError(res.status, data.error || `Fehler ${res.status}`)
  return data as T
}

export const api = {
  state: () => call<StateDTO>('/api/state'),
  claim: (key: string, name: string) => call<SaveResult>('/api/claim', { key, name }),
  release: (key: string, name: string) => call<SaveResult>('/api/release', { key, name }),
  draft: (key: string, name: string, refs: string[]) => call<{ ok: true }>('/api/draft', { key, name, refs }),
  finish: (key: string, name: string, refs: string[]) => call<SaveResult>('/api/finish', { key, name, refs }),
  add: (name: string, cells: string[]) => call<SaveResult>('/api/add', { name, cells }),
  edit: (key: string, name: string, cells: string[]) => call<SaveResult>('/api/edit', { key, name, cells }),
}
