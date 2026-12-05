# ✝︎ Jugendstunde – Nachhören

Web-App, mit der die Jugend die Themen der Jugendstunden unter sich aufteilt, nachhört und die genannten
**Bibelstellen** einträgt. Alles landet direkt in der **Excel-Tabelle in OneDrive**:

| Spalte | Inhalt |
|---|---|
| A–F | Infos zum Thema (werden nur gelesen) |
| G | Name, wer das Thema nachhört – wird eingetragen, sobald jemand „Ich höre das nach“ tippt |
| H | Bibelstellen – wird eingetragen, wenn man „Abschließen“ tippt |

## So funktioniert's

1. App öffnen, **Namen wählen** (wird auf dem Gerät gemerkt).
2. **Offen**: alle Themen, die noch niemand hat. Thema antippen → **🎧 Ich höre das nach** → der Name steht sofort in Spalte G.
3. **Meine**: eigene Themen. Antippen → Bibelstellen eintragen. Abkürzungen gehen, sie werden automatisch ausgeschrieben:
   `joh 3,16` → *Johannes 3,16*, `1kor 13 4-7` → *1. Korinther 13,4-7*, `Gen 1,1` → *1. Mose 1,1*, `Ps 23` → *Psalm 23*.
   Mehrere auf einmal mit `;` trennen. Falsche Kapitel (z. B. Johannes 30) werden angemeckert.
   Der Entwurf wird automatisch gespeichert (auch für andere Geräte).
4. **✓ Abschließen** → die Stellen kommen in Spalte H, z. B. `Johannes 3,16; Römer 8,28`. Später ändern geht auch.
5. **Alle**: Überblick, wer was hat, und was fertig ist.

Ist die Excel-Datei gerade gesperrt, merkt sich die App die Änderung (⏳) und trägt sie automatisch nach (alle 10 Minuten).
Die Formatierung der Tabelle bleibt erhalten; die App ändert nur die Zellen in G und H.
Die Kopfzeile wird automatisch erkannt. Wer die Tabelle in Excel bearbeitet, sieht die Änderungen der App nach dem Neuladen.

## Online stellen – Cloudflare (einmalig)

### 1. Worker anlegen
1. **https://dash.cloudflare.com** → **Workers & Pages → Erstellen → Repository importieren** → Repository `jugendstunde` wählen.
2. Build-Befehl `npm run build`, Bereitstellungsbefehl `npx wrangler deploy` (Standard), Projektname **`jugendstunde`**.
3. Die App läuft dann unter `https://jugendstunde.<konto>.workers.dev`. Jeder Push auf GitHub wird automatisch veröffentlicht.

Der KV-Speicher `jugendstunde-data` ist schon angelegt und in `wrangler.jsonc` eingetragen.

### 2. App bei Microsoft registrieren (damit sie in dein OneDrive schreiben darf)
1. **https://entra.microsoft.com** (oder portal.azure.com) mit deinem Microsoft-Konto öffnen →
   **App-Registrierungen → Neue Registrierung**.
2. Name: `Jugendstunde`. Unterstützte Kontotypen: **„Nur persönliche Microsoft-Konten“**.
3. Umleitungs-URI: Plattform **Web**, Adresse `https://jugendstunde.<konto>.workers.dev/auth/callback` → **Registrieren**.
4. Auf der Übersicht die **Anwendungs-ID (Client-ID)** kopieren.
5. **Zertifikate & Geheimnisse → Neuer geheimer Clientschlüssel** (24 Monate) → den **Wert** kopieren (wird nur einmal angezeigt).
6. **API-Berechtigungen**: `Files.ReadWrite` und `offline_access` (Microsoft Graph, delegiert) – meist schon über die Anmeldung abgedeckt.

### 3. Geheimnisse in Cloudflare eintragen
Worker `jugendstunde` → **Einstellungen → Variablen und Geheimnisse → Hinzufügen** (Typ *Geheimnis*):

| Name | Wert |
|---|---|
| `MS_CLIENT_ID` | Client-ID aus Schritt 2.4 |
| `MS_CLIENT_SECRET` | Geheimer Wert aus Schritt 2.5 |
| `ADMIN_KEY` | ein selbst ausgedachtes Passwort (nur für dich, zum Verbinden) |
| `APP_CODE` | *optional*: Zugangscode, den alle einmal eingeben müssen (sonst kann jeder mit dem Link eintragen) |

Optional als Variable: `SHEET_NAME` (Tabellenblatt, sonst das erste), `NAMES` (Namen mit Komma, sonst die Liste unten),
`EXCEL_SHARE_URL` (anderer Link zur Excel-Datei – steht schon in `wrangler.jsonc`).

### 4. Mit OneDrive verbinden
`https://jugendstunde.<konto>.workers.dev/auth/login` öffnen → `ADMIN_KEY` eingeben → mit dem Microsoft-Konto anmelden,
in dessen OneDrive die Tabelle liegt. Danach zeigt die Seite, wie viele Themen gefunden wurden. Fertig – Link teilen!

Microsoft meldet die App nach 90 Tagen ohne Nutzung ab, und der geheime Schlüssel läuft nach höchstens 24 Monaten ab:
dann Schritt 2.5/3 bzw. 4 wiederholen.

## Namen

Elias Unger, Ben-Gedeon Kandlen, Ben-Luca Funk, Leonell Dück, Juliane Klassen, Sulamit Koop, Salome Töws
(änderbar in `worker/env.ts` oder über die Variable `NAMES`).

## Entwicklung

```bash
npm install
npm test             # Bibelstellen-Erkennung und Excel lesen/schreiben
npm run worker:dev   # App + Worker lokal auf http://localhost:8787
```

Zum Ausprobieren ohne Microsoft: Datei `.dev.vars` mit `DEV_MODE=1` anlegen, `npm run worker:dev`, dann eine Excel-Datei hochladen:
`curl -X POST --data-binary @tests/fixtures/beispiel.xlsx http://localhost:8787/api/dev/upload`.

Aufbau: `src/` App (React + Vite), `src/shared/bible.ts` Bibelstellen, `worker/` Cloudflare Worker
(`onedrive.ts` Microsoft Graph, `xlsx.ts` Excel lesen/schreiben, `topics.ts` Themen aus Spalten A–H).
