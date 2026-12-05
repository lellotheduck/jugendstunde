/** Datenformat zwischen App und Worker */
export interface TopicDTO {
  key: string
  row: number
  /** Spalten A–F */
  cells: string[]
  /** Spalte G */
  name: string
  /** Spalte H */
  refs: string
  /** Änderung noch nicht in der Excel-Datei (wird automatisch nachgetragen) */
  pending: boolean
  /** Entwurf der Bibelstellen (noch nicht abgeschlossen) */
  draft?: string[]
}

export interface StateDTO {
  connected: boolean
  setupMessage?: string
  sheet?: string
  /** Überschriften A–H */
  headers: string[]
  /** Spalte, die den Thementitel enthält (0–5) */
  titleCol: number
  names: string[]
  topics: TopicDTO[]
}

export interface SaveResult {
  ok: true
  /** 'excel' = direkt gespeichert, 'pending' = wird nachgetragen, sobald die Datei frei ist */
  saved: 'excel' | 'pending'
  topic?: TopicDTO
}
