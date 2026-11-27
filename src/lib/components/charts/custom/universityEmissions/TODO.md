# To-do: Hochschul-Emissionen

Stand: 27.11.2026 · Branch `feat/university-emissions`

## Directus

- [ ] Chart-Eintrag für **Aufschlüsselung** anlegen (Sammlung `charts`, z. B. „Emissionen österreichischer Hochschulen“ duplizieren)
  - `custom_sveltestring`: `universityEmissionsBreakdown`
  - Titel/Überschrift/Text, z. B. „Woher die Emissionen österreichischer Hochschulen kommen“
- [ ] Chart-Eintrag für **Kennzahlen** anlegen
  - `custom_sveltestring`: `universityEmissionsKeyFigures`
  - Titel/Überschrift/Text
- [ ] Methodik und Quelle in beiden neuen Einträgen ausfüllen
- [ ] Neue Charts auf der Seite einbinden, auf der der Hochschul-Chart steht
- Platzhalter wie `{{university}}`, `{{total}}`, `{{year}}`, `{{changePercent}}` funktionieren in allen drei Charts

## Daten

- [ ] BOKU: Studierende und Mitarbeitende eintragen (sonst zeigt „Pro Person“ nur „–“)
- [ ] BOKU: klären, ob die Angabe „Gas“ der Kategorie „Wärme“ in ClimCalc entspricht (Hinweis im Datensatz)
- [ ] BOKU: Gebäudebau ist „nicht berichtet“ – nachfragen, ob Werte verfügbar sind

## Code

- [ ] Offene Änderungen committen: Sektor-Aufschlüsselung per Klick, Kennzahlen-Chart, Einheit an der y-Achse, Überschrift entfernt
- [ ] Commits pushen (`git push`)
- [ ] Vorschauseite löschen: `src/routes/dev-preview/university-breakdown/`
- [ ] Fehler im Seiten-Layout prüfen, der beim ersten Laden nach `npm ci` auftaucht (`Cannot read properties of undefined (reading 'translations')`, `src/routes/+layout.svelte`)
- [ ] Prüfen, ob die neue Eigenschaft `onPointClick` im gemeinsamen `Chart.svelte` im Team-Review okay ist

## Ideen

- [ ] Aufschlüsselung: lange Untersektor-Namen in schmalen Balken werden abgekürzt – evtl. kürzere Anzeigenamen
- [ ] Kennzahlen-Chart: eventuell Vergleich mit anderen Hochschulen (Pro-Person-Rangliste)
