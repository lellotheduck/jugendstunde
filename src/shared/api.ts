/** Datenformat zwischen App und Worker */
export interface TopicDTO {
  key: string
  row: number
  /** Spalten A–F */
  cells: string[]
  /** Spalten ab I (z. B. Bemerkung) */
  extra: string[]
  /** Spalte G: wer nachhört */
  name: string
  /** Spalte H: Bibelstellen */
  refs: string
  /** Änderung noch nicht in der Tabelle (wird automatisch nachgetragen) */
  pending: boolean
  /** Entwurf der Bibelstellen (noch nicht abgeschlossen) */
  draft?: string[]
}

export interface ColumnDTO {
  /** Überschrift */
  label: string
  kind: 'text' | 'date' | 'number'
  /** bisherige Werte als Vorschläge beim Hinzufügen (nur bei wenigen verschiedenen) */
  options: string[]
  /** letzter Wert (Vorbelegung beim Hinzufügen) */
  last: string
}

export interface StateDTO {
  connected: boolean
  setupMessage?: string
  backend?: 'google' | 'onedrive' | 'local'
  sheet?: string
  /** A–F */
  columns: ColumnDTO[]
  /** Überschriften ab I */
  extraHeaders: string[]
  nameHeader: string
  refsHeader: string
  /** Spalte mit dem Thementitel (0–5) */
  titleCol: number
  /** Spalten, aus denen der Titel gebildet wird, wenn der Thementitel leer ist */
  fallbackCols: number[]
  /** Spalten, nach denen gruppiert wird (z. B. Datum + Jugendstundenart) */
  groupCols: number[]
  names: string[]
  topics: TopicDTO[]
}

export interface SaveResult {
  ok: true
  /** 'sheet' = direkt gespeichert, 'pending' = wird nachgetragen, sobald die Tabelle frei ist */
  saved: 'sheet' | 'pending'
  topic?: TopicDTO
  /** bei Änderungen: bisheriger Schlüssel des Themas */
  oldKey?: string
}
