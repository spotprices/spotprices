# Energy Price Navigator

Historische und aktuelle Stromspotmarktpreise für Österreich und Deutschland durchstöbern – inklusive Netzentgelten, Abgaben und Anbieteraufschlägen.

**Online:** https://spotprices.github.io/spotprices/

<img width="1636" alt="Screenshot des Energy Price Navigator" src="https://github-production-user-asset-6210df.s3.amazonaws.com/5129074/390427462-5ac3ec83-1903-4fad-b427-ae1084fd8593.png">

## Was ist das?

Ich wollte eine Möglichkeit, historische Stromspotmarktpreise, soweit auf awattar.at verfügbar, zu durchstöbern.

Nach einer Unterhaltung mit ChatGPT kam das hier raus 🙂

## Funktionen

- Stündliche Day-Ahead-Preise für Österreich und Deutschland, frei wählbarer Zeitraum
- Gestapeltes Balkendiagramm mit Zoom und Pan, die aktuelle Stunde ist hervorgehoben
- Karte mit dem aktuellen Preis und seiner Zusammensetzung
- Netzentgelte für 13 österreichische Netzbereiche (Bundesländer sowie Linz, Graz, Innsbruck, Klagenfurt)
- Anbieteraufschläge für aWATTar und SmartEnergy
- Tabelle mit allen Stundenwerten (50 Zeilen pro Seite)

## Wie setzt sich der Preis zusammen?

Alle Werte in ct/kWh:

| Bestandteil | Berechnung |
|---|---|
| Marktpreis | aWATTar-API, EUR/MWh ÷ 10 |
| Netzentgelt | Arbeitspreis + Netzverlustentgelt (Netzebene 7, nicht gemessen), je Region und Jahr |
| Anbieter | aWATTar: 1,5 ct + 3 % vom Marktpreis bis 31.3.2026, danach 1,5 ct fix · SmartEnergy: 1,2 ct fix |
| Abgaben | Elektrizitätsabgabe 1,5 ct (reduziert auf 0,1 ct von 4/2022 bis 12/2024 und ab 1/2026) + Ökostromförderbeitrag 0,796 ct |
| Umsatzsteuer | 20 % auf die Summe |

Es werden nur die verbrauchsabhängigen Kosten gerechnet. Fixe Anteile wie Leistungspreis, Netzpauschale oder Grundgebühren sind nicht enthalten.

### Netzentgelte

Die Netzentgelte kommen zur Laufzeit aus dem Schwesterprojekt [spotprices/gridfees](https://github.com/spotprices/gridfees) (`https://spotprices.github.io/gridfees/v1/all.json`) und decken die Novellen 2015 bis 2027 ab. Zeitabhängige Tarife werden berücksichtigt:

- **bis 2025:** Sommer/Winter × Hoch-/Niedertarif (SHT, SNT, WHT, WNT)
- **ab 2026:** Sommer-Nieder-Arbeitspreis (SNAP), April bis September, 10–16 Uhr
- **ab 1.10.2027:** zusätzlich Winter-Nieder-Arbeitspreis (WiNAP), Oktober bis März, 23–05 Uhr
- **2027:** In Kärnten, Klagenfurt (ab 1.7.) und Salzburg (ab 1.10.) läuft „nicht gemessen" aus, danach gilt der Arbeitspreis von „gemessen bis 10 kW"

Für Jahre ohne eigene Novelle wird die jeweils neueste verwendet.

## Wie funktioniert es?

- **Frontend:** `page/index.html` mit Vanilla JavaScript in `page/js/`, ohne Framework und ohne Build-Schritt. Chart.js und das Zoom-Plugin kommen per CDN.
- **Daten:** `prefetch.js` holt die Marktpreise von `api.awattar.at` und `api.awattar.de`, führt sie mit dem bestehenden Cache zusammen und schreibt `page/cached-data-austria.json` und `page/cached-data-germany.json`.
- **Deployment:** Ein GitHub-Actions-Workflow (`.github/workflows/deploy.yml`) läuft mehrmals täglich, aktualisiert den Cache, legt eine Kopie in `backup/` ab und deployt `page/` auf GitHub Pages.
- **Aktualität:** Endet der Cache vor dem gewählten Enddatum, lädt die Seite den fehlenden Rest direkt von der aWATTar-API nach. Die Preise für morgen erscheinen damit, sobald aWATTar sie veröffentlicht, unabhängig vom Workflow.

## Lokal ausführen

```bash
npm install
node prefetch.js                       # lädt den Cache nach page/
python3 -m http.server -d page 8000    # oder ein anderer statischer Webserver
```

Danach ist die Seite unter http://localhost:8000 erreichbar.

`availableData.js` ist ein kleines Hilfsskript, das per binärer Suche den frühesten verfügbaren Datenpunkt der API ermittelt.

## Datenquellen

- Marktpreise: [aWATTar](https://www.awattar.at/) (`api.awattar.at`, `api.awattar.de`)
- Netzentgelte: E-Control, Systemnutzungsentgelte-Verordnung (SNE-V 2018, ab 2027 SNE-T-V), aufbereitet in [spotprices/gridfees](https://github.com/spotprices/gridfees)

Alle Angaben ohne Gewähr – maßgeblich ist die Abrechnung des jeweiligen Anbieters und Netzbetreibers.

## Lizenz

[MIT](LICENSE)
