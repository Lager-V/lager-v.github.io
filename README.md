# San-Lager DLRG

Lagerbestand für den San-Bereich: Verbrauch per QR-Code buchen, Bestand in Lager und Rucksäcken, Nachbestellliste, Verbrauch nach Jahreszeit.

- Läuft über GitHub Pages, Daten bei Supabase (Projekt „Strömungsretter Varel“, Region Frankfurt, Konto stroemungsrettervarel).
- Buchen geht für alle ohne Anmeldung. Die Verwaltung (Artikel, Bestückung, Etiketten) kann mit einer PIN gesperrt werden.
- Beim ersten Start wird die Materialliste automatisch angelegt. Alle Bestände stehen auf 0, deshalb einmal Inventur im Lager und in jedem Rucksack machen.

## Datenbank

Die Apps sprechen weiter die alten Firebase-Adressen an; `fbshim.js` leitet diese Aufrufe auf Supabase um
(Tabellen `fb_nodes`/`fb_events`, Funktionen `fb_get`/`fb_put`/`fb_patch`/`fb_post`). Dieselbe Datei liegt auch
bei lst-sim.github.io (Leitstellen-Simulator, ORGL-Karte). Das Einrichtungs-Skript steht in `tools/supabase-setup.sql`.
Simulator-Sitzungen, die 30 Tage nicht benutzt wurden, werden automatisch gelöscht (nie die Einstellungen `LST-SIM-STANDARD`).
Kostenlose Supabase-Projekte pausieren nach 7 Tagen ohne Zugriff; die stündliche Mail-Prüfung verhindert das.

## Sicherheit

Wer die Adresse der Seite kennt, kann lesen und buchen. Die PIN schützt die Verwaltung nur in der Oberfläche; technisch Versierte könnten die Datenbank trotzdem direkt ändern. Keine Patientendaten eintragen.
