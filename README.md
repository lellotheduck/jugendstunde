# ✝︎ Jugendstunde – Nachhören

Web-App, mit der die Jugend die Themen der Jugendstunden unter sich aufteilt, nachhört und die genannten
**Bibelstellen** einträgt. Alles landet direkt in der **Google Tabelle** – du kannst dort gleichzeitig live mitarbeiten.
Wer die App benutzt, muss sich **nirgends anmelden**.

| Spalte | Inhalt |
|---|---|
| A–F | Datum, Dateiname, Jugendstundenart, Bezeichnung, Name Beitrag, Themen bezeichnung (werden nur gelesen) |
| G | **Nachgehört von** – wird eingetragen, sobald jemand „Ich höre das nach“ tippt |
| H | **Bibelstelle** – wird eingetragen, wenn man „Abschließen“ tippt |
| I | Bemerkung (wird in der App angezeigt) |

## So funktioniert's

1. App öffnen, **Namen wählen** (wird auf dem Gerät gemerkt).
2. **Offen**: alle Themen ohne Namen und ohne Bibelstellen, nach Datum gruppiert. Thema antippen → **🎧 Ich höre das nach** → der Name steht sofort in Spalte G.
3. **Meine**: eigene Themen. Antippen → Bibelstellen eintragen. Abkürzungen gehen, sie werden automatisch ausgeschrieben:
   `joh 3,16` → *Johannes 3,16*, `1kor 13 4-7` → *1. Korinther 13,4-7*, `Gen 1,1` → *1. Mose 1,1*, `Ps 23` → *Psalm 23*.
   Mehrere auf einmal mit `;` trennen. Falsche Kapitel (z. B. Johannes 30) werden angemeckert.
   Der Entwurf wird automatisch gespeichert (auch für andere Geräte).
4. **✓ Abschließen** → die Stellen kommen in Spalte H, z. B. `Johannes 3,16; Römer 8,28`. Später ändern geht auch.
5. **Alle**: Überblick, wer was hat und was fertig ist.
6. **＋ Thema hinzufügen** (unter „Offen“ ganz unten oder bei „Alle“): neue Zeile unten in der Tabelle, mit Vorschlägen
   für Jugendstundenart und Bezeichnung. Mit „+ weiteres“ bleiben Datum und Jugendstundenart für den nächsten Eintrag stehen.
   Neue Themen kannst du natürlich auch direkt in der Google Tabelle eintragen.

Ist die Tabelle gerade blockiert, merkt sich die App die Änderung (⏳) und trägt sie automatisch nach (alle 10 Minuten).

## Einrichten (einmalig)

### 1. Tabelle in Google Drive
1. Die vorbereitete Datei `Themen_2026_fuer_Google.xlsx` (neue Spalte G „Nachgehört von“) bei **https://drive.google.com**
   hochladen: **Neu → Datei hochladen**.
2. Rechtsklick auf die Datei → **Öffnen mit → Google Tabellen**. Dann **Datei → Als Google Tabellen speichern**.
   Ab jetzt mit dieser Google Tabelle arbeiten (die .xlsx kann gelöscht werden).
   Wichtig: In Google unter **Datei → Einstellungen** das Gebietsschema **Deutschland** wählen (für das Datumsformat).

### 2. Google-Skript einfügen
1. In der Google Tabelle: **Erweiterungen → Apps Script**.
2. Den gesamten Inhalt von [`google/Code.gs`](google/Code.gs) einfügen (vorhandenen Text ersetzen).
3. In der Zeile `const PASSWORT = 'HIER-EIGENES-PASSWORT'` ein eigenes Passwort eintragen (z. B. zufällige Buchstaben/Zahlen) → **💾 Speichern**.
4. Oben rechts **Bereitstellen → Neue Bereitstellung** → ⚙︎ Typ **Web-App**
   · Ausführen als: **Ich** · Zugriff: **Jeder** → **Bereitstellen**.
5. **Zugriff autorisieren** → dein Google-Konto wählen → bei „Google hat diese App nicht überprüft“ auf
   **Erweitert → Zu … wechseln (unsicher)** → **Zulassen**. (Das Skript ist deins, es läuft nur in deiner Tabelle.)
6. Die **Web-App-URL** (endet auf `/exec`) kopieren.

### 3. Cloudflare
1. **https://dash.cloudflare.com** → **Workers & Pages → Erstellen → Repository importieren** → `jugendstunde` wählen
   (falls es fehlt: GitHub-Berechtigungen bearbeiten und das Repository freigeben).
2. Build-Befehl `npm run build`, Bereitstellungsbefehl `npx wrangler deploy`, Projektname **`jugendstunde`** → Bereitstellen.
3. Worker → **Einstellungen → Variablen und Geheimnisse → Hinzufügen** (Typ *Geheimnis*):

| Name | Wert |
|---|---|
| `GOOGLE_SCRIPT_URL` | die Web-App-URL aus 2.6 |
| `GOOGLE_TOKEN` | das Passwort aus 2.3 |
| `APP_CODE` | *optional*: Zugangscode, den alle einmal eingeben müssen (sonst kann jeder mit dem Link eintragen) |

4. Noch einmal **Bereitstellen** – fertig. Die App läuft unter `https://jugendstunde.<konto>.workers.dev`.
   Jeder Push auf GitHub wird automatisch veröffentlicht. Der KV-Speicher für Entwürfe wird beim ersten Deploy automatisch angelegt.

Nach Änderungen am Google-Skript: **Bereitstellen → Bereitstellungen verwalten → ✏️ → Version: Neue Version** (die URL bleibt gleich).

<details>
<summary>Alternative: OneDrive-Excel statt Google Tabelle</summary>

Ohne `GOOGLE_SCRIPT_URL` arbeitet die App direkt mit der Excel-Datei aus `EXCEL_SHARE_URL` (in `wrangler.jsonc`). Dafür:
App bei **https://entra.microsoft.com** registrieren („Nur persönliche Microsoft-Konten“, Umleitungs-URI (Web)
`https://jugendstunde.<konto>.workers.dev/auth/callback`, geheimen Clientschlüssel erzeugen), in Cloudflare
`MS_CLIENT_ID`, `MS_CLIENT_SECRET` und `ADMIN_KEY` eintragen und einmal `/auth/login` öffnen.
</details>

## Namen

Elias Unger, Ben-Gedeon Kandlen, Ben-Luca Funk, Leonell Dück, Juliane Klassen, Sulamit Koop, Salome Töws
(änderbar in `worker/env.ts` oder über die Variable `NAMES`).

## Entwicklung

```bash
npm install
npm test             # Bibelstellen-Erkennung und Excel lesen/schreiben
npm run worker:dev   # App + Worker lokal auf http://localhost:8787
```

Zum Ausprobieren ohne Google/Microsoft: Datei `.dev.vars` mit `DEV_MODE=1` anlegen, `npm run worker:dev`, dann eine Excel-Datei hochladen:
`curl -X POST --data-binary @tests/fixtures/beispiel.xlsx http://localhost:8787/api/dev/upload`.

Aufbau: `src/` App (React + Vite), `src/shared/bible.ts` Bibelstellen, `google/Code.gs` Skript für die Google Tabelle,
`worker/` Cloudflare Worker (`backends.ts` Google/OneDrive, `onedrive.ts` Microsoft Graph, `xlsx.ts` Excel lesen/schreiben,
`topics.ts` Themen aus den Spalten).
