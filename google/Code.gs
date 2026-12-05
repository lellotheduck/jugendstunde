/**
 * Jugendstunde – Verbindung zwischen App und Google Tabelle
 *
 * Einrichten (einmalig):
 * 1. Google Tabelle öffnen → Erweiterungen → Apps Script → diesen Text komplett einfügen.
 * 2. Unten bei PASSWORT ein eigenes Passwort eintragen (dasselbe kommt in Cloudflare als GOOGLE_TOKEN).
 * 3. Speichern (💾), dann oben rechts: Bereitstellen → Neue Bereitstellung → Typ „Web-App“
 *    · Ausführen als: Ich      · Zugriff: Jeder
 *    → Bereitstellen → Zugriff erlauben (mit deinem Google-Konto) → die Web-App-URL (…/exec) kopieren.
 * 4. Die URL kommt in Cloudflare als GOOGLE_SCRIPT_URL.
 *
 * Nach einer Änderung an diesem Skript: Bereitstellen → Bereitstellungen verwalten → ✏️ → Version „Neue Version“.
 */

const PASSWORT = 'HIER-EIGENES-PASSWORT'
const TABELLENBLATT = '' // leer = erstes Tabellenblatt

function blatt_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet()
  const sh = TABELLENBLATT ? ss.getSheetByName(TABELLENBLATT) : ss.getSheets()[0]
  if (!sh) throw new Error('Tabellenblatt nicht gefunden: ' + TABELLENBLATT)
  return sh
}

function antwort_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON)
}

/** App liest die Tabelle (angezeigte Werte, z. B. Datum als 16.01.2026) */
function doGet(e) {
  if (PASSWORT === 'HIER-EIGENES-PASSWORT' || (e.parameter.token || '') !== PASSWORT) return antwort_({ error: 'token' })
  const sh = blatt_()
  return antwort_({ sheet: sh.getName(), values: sh.getDataRange().getDisplayValues() })
}

/**
 * App schreibt Zellen: { token, updates: [{ row, col, value, type, check }] }
 * row ab 1, col ab 0 (0 = A). type: 'date' (JJJJ-MM-TT), 'number' oder Text.
 * check: erwarteter Inhalt von A–F in der Zeile – passt er nicht (Zeilen verschoben), wird nichts geschrieben.
 */
function doPost(e) {
  let body
  try {
    body = JSON.parse(e.postData.contents)
  } catch (err) {
    return antwort_({ error: 'Ungültige Anfrage' })
  }
  if (PASSWORT === 'HIER-EIGENES-PASSWORT' || body.token !== PASSWORT) return antwort_({ error: 'token' })

  const lock = LockService.getScriptLock()
  if (!lock.tryLock(20000)) return antwort_({ locked: true })
  try {
    const sh = blatt_()
    const updates = body.updates || []
    const norm = (s) => String(s).trim().replace(/\s+/g, ' ')

    // 1. prüfen, ob die Zeilen noch passen
    for (const u of updates) {
      if (!u.check) continue
      const cur = sh.getRange(u.row, 1, 1, u.check.length).getDisplayValues()[0].map(norm)
      if (cur.join('␟') !== u.check.map(norm).join('␟')) return antwort_({ conflict: true })
    }

    // 2. neue Zeilen: Formatierung der Zeile darüber übernehmen
    const lastCol = sh.getLastColumn()
    const newRows = [...new Set(updates.filter((u) => u.check && u.check.every((c) => c === '')).map((u) => u.row))]
    for (const row of newRows) {
      if (row < 3) continue
      sh.getRange(row - 1, 1, 1, lastCol).copyTo(sh.getRange(row, 1, 1, lastCol), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false)
      // abwechselnde Farben (falls eingerichtet) mitwachsen lassen
      sh.getBandings().forEach((b) => {
        const r = b.getRange()
        if (r.getLastRow() === row - 1) b.setRange(r.offset(0, 0, r.getNumRows() + 1))
      })
    }

    // 3. schreiben
    for (const u of updates) {
      const cell = sh.getRange(u.row, u.col + 1)
      const v = u.value == null ? '' : String(u.value)
      if (!v) cell.clearContent()
      else if (u.type === 'date') {
        const p = v.split('-').map(Number)
        cell.setValue(new Date(p[0], p[1] - 1, p[2]))
      } else if (u.type === 'number' && !isNaN(Number(v.replace(',', '.')))) cell.setValue(Number(v.replace(',', '.')))
      else {
        // Texte wie "3,16" oder "1.2" nicht als Zahl/Datum deuten lassen
        if (/^[\d\s.,:\/+\-]+$/.test(v)) cell.setNumberFormat('@')
        cell.setValue(v)
      }
    }
    SpreadsheetApp.flush()
    return antwort_({ ok: true })
  } catch (err) {
    return antwort_({ error: String(err && err.message ? err.message : err) })
  } finally {
    lock.releaseLock()
  }
}

/** Zum Testen im Skript-Editor: ▶ „test“ ausführen – zeigt die ersten Zeilen im Protokoll */
function test() {
  const sh = blatt_()
  Logger.log('Tabellenblatt: ' + sh.getName())
  Logger.log(JSON.stringify(sh.getRange(1, 1, Math.min(4, sh.getLastRow()), sh.getLastColumn()).getDisplayValues()))
}
