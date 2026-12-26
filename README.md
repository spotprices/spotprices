# Energy Price Navigator

Historische und aktuelle Stromspotmarktpreise für Österreich und Deutschland durchstöbern – inklusive Netzentgelten, Abgaben und Anbieteraufschlägen.

**Online:** https://spotprices.github.io/spotprices/

<img width="1636" alt="Screenshot des Energy Price Navigator" src="https://github-production-user-asset-6210df.s3.amazonaws.com/5129074/390427462-5ac3ec83-1903-4fad-b427-ae1084fd8593.png">

## Was ist das?

Ich wollte eine Möglichkeit, historische Stromspotmarktpreise, soweit auf awattar.at verfügbar, zu durchstöbern.

Nach einer Unterhaltung mit ChatGPT kam das hier raus 🙂

## Funktionen

- Stündliche Day-Ahead-Preise für Österreich und Deutschland, frei wählbarer Zeitraum mit Schnellauswahl (heute, heute + morgen, 7 Tage, 30 Tage)
- Gestapeltes Balkendiagramm mit Zoom, die aktuelle Stunde ist markiert; längere Zeiträume werden als Tages- oder Monatsmittel gezeigt
- Übersicht mit aktuellem Preis samt Einordnung (günstig/mittel/teuer), den günstigsten 3 Stunden voraus sowie Durchschnitt, Minimum und Maximum
- Land, Region, Anbieter und Zeitraum stehen in der URL (verlinkbar) und werden für den nächsten Besuch gemerkt
- Netzentgelte für 13 österreichische Netzbereiche (Bundesländer sowie Linz, Graz, Innsbruck, Klagenfurt)
- Anbieteraufschläge für aWATTar und SmartEnergy
- Tabelle mit allen Werten und Preisbestandteilen (50 Zeilen pro Seite)
- Für Deutschland wird nur der Marktpreis gezeigt; Netzentgelte, Abgaben und Anbieterkosten gibt es nur für Österreich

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
- **Daten:** Die Marktpreise liegen als eine Datei pro Land und Jahr unter `page/data/<land>/<jahr>.json` im Repository. `prefetch.js` holt neue Preise von `api.awattar.at` und `api.awattar.de` und hängt sie an die Datei des laufenden Jahres an; abgeschlossene Jahre bleiben unverändert. Die Seite lädt nur die Jahre, die im gewählten Zeitraum liegen.
- **Deployment:** Ein GitHub-Actions-Workflow (`.github/workflows/deploy.yml`) läuft mehrmals täglich, aktualisiert die Daten, committet sie und deployt `page/` auf GitHub Pages.
- **Aktualität:** Enden die Dateien vor dem gewählten Enddatum, lädt die Seite den fehlenden Rest direkt von der aWATTar-API nach. Die Preise für morgen erscheinen damit, sobald aWATTar sie veröffentlicht (ab etwa 13:30), unabhängig vom Workflow.

### Datenformat

```json
{ "segments": [ { "start": 1767225600000, "step": 3600000, "prices": [85.09, 80.29, 64.41] } ] }
```

Ein Segment ist eine lückenlose Folge gleich langer Intervalle: `start` ist der Beginn des ersten Intervalls (Unix-Millisekunden), `step` die Intervalllänge, `prices` die Marktpreise in EUR/MWh. Bei einer Lücke oder einer anderen Intervalllänge beginnt ein neues Segment. Die Jahre sind UTC-Jahre. `index.json` nennt die vorhandenen Jahre sowie Beginn und Ende der Daten.

## Lokal ausführen

```bash
python3 -m http.server -d page 8000    # oder ein anderer statischer Webserver
```

Danach ist die Seite unter http://localhost:8000 erreichbar. Die Daten liegen im Repository; mit `npm install` und `node prefetch.js` lassen sie sich lokal auf den neuesten Stand bringen.

`availableData.js` ist ein kleines Hilfsskript, das per binärer Suche den frühesten verfügbaren Datenpunkt der API ermittelt.

## Datenquellen

- Marktpreise: [aWATTar](https://www.awattar.at/) (`api.awattar.at`, `api.awattar.de`)
- Netzentgelte: E-Control, Systemnutzungsentgelte-Verordnung (SNE-V 2018, ab 2027 SNE-T-V), aufbereitet in [spotprices/gridfees](https://github.com/spotprices/gridfees)

Alle Angaben ohne Gewähr – maßgeblich ist die Abrechnung des jeweiligen Anbieters und Netzbetreibers.

## Lizenz

[MIT](LICENSE)
