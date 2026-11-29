# To-do: Hochschul-Emissionen

Stand: 27.11.2026 · Branch `feat/university-emissions`

## Directus

- [x] Chart-Eintrag für **Aufschlüsselung** angelegt: „genaue details“ (`2c415638-aaec-4156-b2a7-a215ff034a44`, `universityEmissionsBreakdown`)
- [x] Chart-Eintrag für **Kennzahlen** angelegt: „Textboxen“ (`15dbf644-3d00-48a5-b484-d2b17e816eee`, `universityEmissionsKeyFigures`)
- [ ] Sinnvolle Titel, Überschriften und Texte für beide neuen Einträge (derzeit Kopie des Hauptcharts)
- [ ] Methodik und Quelle in beiden neuen Einträgen prüfen
- [ ] Neue Charts auf der Seite einbinden, auf der der Hochschul-Chart steht
- Platzhalter wie `{{university}}`, `{{total}}`, `{{year}}`, `{{changePercent}}` funktionieren in allen drei Charts

## Daten

- [ ] BOKU: Studierende und Mitarbeitende eintragen (sonst zeigt „Pro Person“ nur „–“)
- [ ] BOKU: klären, ob die Angabe „Gas“ der Kategorie „Wärme“ in ClimCalc entspricht (Hinweis im Datensatz)
- [ ] BOKU: Gebäudebau ist „nicht berichtet“ – nachfragen, ob Werte verfügbar sind

## Code

- [x] Offene Änderungen committen: Sektor-Aufschlüsselung per Klick, Kennzahlen-Chart, Einheit an der y-Achse, Überschrift entfernt
- [ ] Commits pushen (`git push`)
- [ ] Vorschauseite löschen: `src/routes/dev-preview/university-breakdown/`
- [ ] Fehler im Seiten-Layout prüfen, der beim ersten Laden nach `npm ci` auftaucht (`Cannot read properties of undefined (reading 'translations')`, `src/routes/+layout.svelte`)
- [ ] Prüfen, ob die neue Eigenschaft `onPointClick` im gemeinsamen `Chart.svelte` im Team-Review okay ist

## Modal Split (`universityModalSplit`)

- [x] Daten in Directus: `universities_modal_split` (152 Zeilen), 19 Hochschulen in `universities` ergänzt, Felder `region` und `show_name`
  - Import: `flow/manual/university-modal-split-import.mjs`, Rohdaten/CSV in `Klimadashboard/hochschulen/`
  - Quelle: Allianz Nachhaltige Universitäten, Modal Splits der Allianzuniversitäten (07.04.2026)
- [ ] Chart-Eintrag in Directus anlegen: `custom_sveltestring` = `universityModalSplit`, Titel und Text
- [ ] UWK Studierende nachfragen (Fuß und Rad 0 % – nicht erhoben?), dann ergänzen und Import erneut laufen lassen
- [ ] ISTA und Vetmeduni: Werte für Studierende fehlen
- [ ] Methodik klären für die Info-Box: Stichprobe, Rücklauf, Wege oder Personen, Fahrgemeinschaften
- Namentlich gezeigt werden nur Hochschulen mit `show_name` (BOKU, mdw, WU, Uni Wien), alle anderen als „Hochschule A, B, …“

## Infotexte

- [x] Directus-Sammlung `universities_subcategories` (key, label, info) angelegt, öffentlich lesbar
  - Import: `flow/manual/university-subcategory-info-import.mjs`, Texte in `Klimadashboard/hochschulen/university_subcategory_info.json`
- [ ] Texte für die „?“-Boxen schreiben (Feld `info` in Directus oder in der JSON-Datei); Entwürfe für Strom und Dienstreisen liegen vor

## Ideen

- [ ] Aufschlüsselung: lange Untersektor-Namen in schmalen Balken werden abgekürzt – evtl. kürzere Anzeigenamen
- [ ] Kennzahlen-Chart: eventuell Vergleich mit anderen Hochschulen (Pro-Person-Rangliste)
