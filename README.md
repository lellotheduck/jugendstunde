# ✝︎ Jugendstunde – Nachhören

Web-App, mit der die Jugend die Themen der Jugendstunden unter sich aufteilt, nachhört und die genannten
**Bibelstellen** einträgt. Die Tabelle liegt **direkt in der App** (bei Cloudflare) – keine Verbindung zu Google oder
Microsoft nötig, niemand muss sich anmelden. Über **⬇ Excel herunterladen** bekommst du sie jederzeit als Datei.

| Spalte | Inhalt |
|---|---|
| A–F | Datum, Dateiname, Jugendstundenart, Bezeichnung, Name Beitrag, Themen bezeichnung |
| G | **Nachgehört von** – wird eingetragen, sobald jemand „Ich höre das nach“ tippt |
| H | **Bibelstelle** – wird eingetragen, wenn man „Abschließen“ tippt |
| I | Bemerkung (wird in der App angezeigt) |

Beim allerersten Start übernimmt die App die Themen aus `worker/seed/Themen_2026.xlsx`.

## So funktioniert's

1. App öffnen, **Namen wählen** (wird auf dem Gerät gemerkt).
2. **Offen**: alle Themen ohne Namen und ohne Bibelstellen, nach Datum gruppiert. Thema antippen → **🎧 Ich höre das nach**.
3. **Meine**: eigene Themen. Antippen → Bibelstellen eintragen. Abkürzungen und Tippfehler gehen, sie werden automatisch
   ausgeschrieben: `joh 3,16` → *Johannes 3,16*, `1kor 13 4-7` → *1. Korinther 13,4-7*, `Gen 1,1` → *1. Mose 1,1*,
   `Jokubus 1,2` → *Jakobus 1,2*. Mehrere auf einmal mit `;` trennen. Falsche Kapitel werden angemeckert.
   Der Entwurf wird automatisch gespeichert (auch für andere Geräte).
4. **✓ Abschließen** → die Stellen kommen in Spalte H, z. B. `Johannes 3,16; Römer 8,28`. Später ändern geht auch.
5. **Alle**: Überblick, wer was hat und was fertig ist – und **⬇ Excel herunterladen**.
6. **＋ Thema hinzufügen** (unter „Offen“ ganz unten oder bei „Alle“ → „＋ Thema“): neue Zeile unten in der Tabelle, mit
   Vorschlägen für Jugendstundenart und Bezeichnung. Mit „+ weiteres“ bleiben Datum und Jugendstundenart stehen.

## Online stellen – Cloudflare

1. **https://dash.cloudflare.com** → **Workers & Pages → Erstellen → Repository importieren** → `jugendstunde`.
2. Build-Befehl `npm run build`, Bereitstellungsbefehl `npx wrangler deploy`, Projektname **`jugendstunde`**.
3. Fertig: Die Adresse steht beim Worker oben (bzw. **Einstellungen → Domains & Routes**), z. B.
   `https://jugendstunde.<konto>.workers.dev`. Jeder Push auf GitHub wird automatisch veröffentlicht – die eingetragenen
   Daten bleiben dabei erhalten.

Optional unter **Einstellungen → Variablen und Geheimnisse** (Typ *Geheimnis*):

| Name | Wofür |
|---|---|
| `APP_CODE` | Zugangscode, den alle einmal eingeben müssen (sonst kann jeder mit dem Link eintragen) |
| `ADMIN_KEY` | erlaubt, die ganze Tabelle durch eine Excel-Datei zu ersetzen (z. B. neues Jahr):<br>`curl -X POST --data-binary @datei.xlsx "https://jugendstunde.<konto>.workers.dev/api/admin/upload?key=ADMIN_KEY"` |

<details>
<summary>Alternativ: Google Tabelle oder OneDrive-Excel als Speicher</summary>

- **Google Tabelle:** Tabelle in Google Drive anlegen, unter **Erweiterungen → Apps Script** den Inhalt von
  [`google/Code.gs`](google/Code.gs) einfügen, Passwort eintragen, als **Web-App** (Ausführen als: Ich, Zugriff: Jeder)
  bereitstellen. In Cloudflare `GOOGLE_SCRIPT_URL` (…/exec) und `GOOGLE_TOKEN` (Passwort) eintragen.
- **OneDrive-Excel:** App bei **https://entra.microsoft.com** registrieren („Nur persönliche Microsoft-Konten“,
  Umleitungs-URI (Web) `…/auth/callback`, geheimer Clientschlüssel), in Cloudflare `MS_CLIENT_ID`, `MS_CLIENT_SECRET`,
  `ADMIN_KEY` eintragen, einmal `/auth/login` öffnen. Datei: `EXCEL_SHARE_URL` in `wrangler.jsonc`.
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

`npm run worker:dev` startet mit der Tabelle aus `worker/seed/` (lokal gespeichert in `.wrangler/`).

Aufbau: `src/` App (React + Vite), `src/shared/bible.ts` Bibelstellen, `google/Code.gs` Skript für die Google Tabelle,
`worker/` Cloudflare Worker (`sheetStore.ts` Tabelle in Cloudflare, `backends.ts` Speicherorte, `onedrive.ts` Microsoft Graph, `xlsx.ts` Excel lesen/schreiben,
`topics.ts` Themen aus den Spalten).
