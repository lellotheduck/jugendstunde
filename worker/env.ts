export interface Env {
  ASSETS: Fetcher
  DATA: KVNamespace
  /** Tabelle direkt in Cloudflare (Durable Object) */
  SHEET: DurableObjectNamespace<import('./sheetStore').SheetStore>
  /** Google Tabelle: Adresse der Web-App aus google/Code.gs (…/exec) */
  GOOGLE_SCRIPT_URL?: string
  /** Passwort, das auch oben im Google-Skript steht */
  GOOGLE_TOKEN?: string
  /** Freigabelink der Excel-Datei in OneDrive (nur ohne Google) */
  EXCEL_SHARE_URL?: string
  /** Tabellenblatt (leer = erstes sichtbares) */
  SHEET_NAME?: string
  /** Namen, mit Komma getrennt (leer = Standardliste) */
  NAMES?: string
  /** Azure/Entra-App */
  MS_CLIENT_ID?: string
  MS_CLIENT_SECRET?: string
  MS_TENANT?: string
  /** Schlüssel für /auth/login (Verbinden mit OneDrive) */
  ADMIN_KEY?: string
  /** optionaler Zugangscode für die App */
  APP_CODE?: string
  /** feste öffentliche Adresse (für die Anmelde-Rückleitung), sonst die aufgerufene */
  PUBLIC_URL?: string
}

export const DEFAULT_NAMES = [
  'Elias Unger',
  'Ben-Gedeon Kandlen',
  'Ben-Luca Funk',
  'Leonell Dück',
  'Juliane Klassen',
  'Sulamit Koop',
  'Salome Töws',
]

export const names = (env: Env) =>
  env.NAMES?.trim()
    ? env.NAMES.split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : DEFAULT_NAMES
