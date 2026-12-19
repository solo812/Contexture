<p align="center">
  <img src="../../plugins/contexture/skills/setup/inspector/contexture-inspect.svg" width="64" height="64" alt="">
</p>
<h1 align="center">Contexture</h1>
<p align="center"><strong>Der bessere Weg, Kontext zwischen Menschen und KI zu teilen</strong></p>
<p align="center">
  Ersetze verstreute Kontextdateien durch ein lebendiges Produkthandbuch in Git.<br>
  Menschen lesen es in der laufenden App, Programmierassistenten über MCP, und die wichtigen Regeln sind vor versehentlichen Änderungen geschützt.<br>
  Geschäftsregeln, Funktionen, Ansichten, Code und Tests, miteinander verknüpft.
</p>
<p align="center">
  <a href="#in-drei-schritten-loslegen"><img alt="Contexture installieren" src="https://img.shields.io/badge/Contexture%20installieren-285DCD?style=for-the-badge" height="30"></a>
  <a href="https://contexture.tools/de/get-started/"><img alt="Dokumentation" src="https://img.shields.io/badge/Dokumentation-285DCD?style=for-the-badge" height="30"></a>
  <a href="https://discord.gg/JH9fq9tNr"><img alt="Discord beitreten" src="https://img.shields.io/badge/Discord%20beitreten-5865F2?style=for-the-badge&amp;logo=discord&amp;logoColor=white" height="30"></a>
  <a href="#mitwirken"><img alt="PRs willkommen" src="https://img.shields.io/badge/PRs-willkommen-122D70?style=for-the-badge" height="30"></a>
</p>

<p align="center">
  <sub><a href="../../README.md">English</a> · <a href="es.md">Español</a> · <a href="pt-BR.md">Português (Brasil)</a> · <a href="fr.md">Français</a> · <strong>Deutsch</strong> · <a href="ja.md">日本語</a> · <a href="zh-CN.md">简体中文</a></sub>
</p>

<p align="center">
  <a href="../../assets/diagrams/before-after.svg"><img src="../../assets/diagrams/before-after.svg" width="820" alt="Vorher: Die Regeln sind über sieben Markdown-Dateien verstreut, Programmierassistenten handeln nach dem, was sie gerade lesen, und eine unbeabsichtigte Regeländerung geht in einem Pull Request mit 15.204 Zeilen unter. Nachher, mit Contexture: Bei einer gesperrten Regel muss der Agent erst fragen, und ein Mensch gibt frei oder lehnt ab. Eine Änderung an einer entsperrten Regel läuft weiter und wird zur Information angezeigt."></a>
</p>

## Das Problem

Je mehr Arbeit Teams an KI-Agenten abgeben, desto mehr gilt: **Was ausgeliefert wird, ist nur so gut wie der Kontext dahinter.** Bevor jemand die Software ändert, muss ein Mensch oder ein Agent die Geschäftsregeln, die Funktionen, die UI-Abläufe und die jüngsten Änderungen kennen.

Heute steckt dieser Kontext meist in **Dutzenden Markdown- und HTML-Dateien**, verstreut im Repository, dazu ein, zwei Tabellen und das, was jemand im Kopf hat. Was als Hilfe beginnt, wird zur Last:

- **Niemand kann es lesen.** Eine Passage zu finden und zu prüfen, ob sie noch stimmt, dauert länger als die Änderung selbst. Lange Dateien werden nur überflogen, und Ausnahmen gehen unter.
- **Es gerät in Vergessenheit.** Menschen und Agenten hören auf, die Dateien zu pflegen. Kopien derselben Regel entwickeln sich auseinander, und fehlende Dokumentation fällt gar nicht erst auf.
- **Veralteter Kontext richtet Schaden an.** Der nächste Agent hält eine überholte Datei für die Wahrheit und baut selbstsicher das falsche Verhalten.
- **Agenten laden zu viel oder zu wenig.** Sie lesen ganze Dateien, verbrauchen Tokens für Nebensächliches, und eine neue Sitzung übersieht dieselbe Ausnahme, die gestern schon ein Kollege übersehen hat.
- **Nichts ist verknüpft.** Eine Regel verweist weder auf die Ansicht, für die sie gilt, noch auf den Code, der sie umsetzt, oder den Test, der sie belegt. Niemand kann sicher sagen, was ein Button tut.
- **Nichts ist geschützt.** Eine kritische Regel ist nur ein weiterer Absatz in einer Datei. Ein Agent kann das Verhalten dahinter ändern, und wer prüft, merkt es kaum.

## Was du mit Contexture bekommst

Contexture erstellt und pflegt **ein gemeinsames Produkthandbuch in Git**, aus strukturierten, verknüpften Einträgen statt loser Prosa. Product Owner formulieren Regeln in Alltagssprache. Entwickler verknüpfen sie mit Code und Tests. KI-Agenten rufen in jeder Sitzung genau die Einträge ab, die eine Aufgabe braucht.

<p align="center">
  <a href="../../assets/diagrams/one-guide.svg"><img src="../../assets/diagrams/one-guide.svg" width="820" alt="Verstreute, veraltete und doppelte Kontextdateien werden durch ein Contexture-Produkthandbuch in Git ersetzt. Es verknüpft Geschäftsabläufe, Funktionen und Geschäftsregeln mit Ansichten, Code, Tests und Lücken. Die laufende App, das Portal und der Programmierassistent lesen denselben Eintrag."></a>
</p>

Zusammen geben sie deinem Team einen aufgeräumteren Weg, das Produkt heute zu verstehen und dieses Verständnis zu bewahren, während es sich verändert:

| | Was du bekommst | Wie |
|---|---|---|
| **Geordnet** | Ein Ort für das, was das Produkt tut und warum | Typisierte, verknüpfte Einträge mit stabilen IDs folgen **Geschäftsablauf → Funktion → Geschäftsregel**. Ansichten, Berechnungen, Codepfade, Tests, Integrationen, Lücken und To-dos hängen an diesem Rückgrat. |
| **Lesbar** | Jeder findet die Antwort, ohne Code zu lesen | In der laufenden App über eine Seite, einen Tab, eine Karte oder einen Button fahren und die Regeln dahinter sehen. Das ganze Handbuch im Portal durchstöbern und durchsuchen. |
| **Aktuell** | Das Handbuch hält mit dem Code Schritt | Einträge werden mit dem Code versioniert, den sie beschreiben. Eine optionale Aktualisierung läuft nach jedem Commit, Agenten aktualisieren die Einträge, die ihr Diff berührt, und Widersprüche landen bei einem Menschen. |
| **Bereit für Agenten** | Agenten starten mit den richtigen Fakten | Ein schreibgeschützter MCP-Server liefert eine kurze Zusammenfassung mit den relevanten Regeln, Ausnahmen, Lücken, Codepfaden und dem nächsten auszuführenden Test. |
| **Geschützt** | Kritische Regeln ändern sich nicht aus Versehen | Sperrst du eine Regel, wird jede Änderung eines Agenten an ihr oder am Code dahinter zur Prüfung angehalten. Freigeben kann nur ein Mensch. |
| **Prüfbar** | KI-Arbeit ist schneller kontrolliert | Eine vorgeschlagene Änderung sagt, was sich ändert, warum und wen es betrifft. Genauer Wortlaut, Dateien und Testbelege sind einen Klick entfernt. |

### Ein Eintrag an drei Orten

| Wo | Für wen | Was passiert |
|---|---|---|
| 🔍 **In deiner laufenden App** | Alle | Kontexthinweise einschalten, über eine Seite, einen Tab, eine Karte oder einen Button fahren und die Regeln, Funktionen und Tests dahinter lesen. Kein Wühlen in Dateien. |
| 🗂️ **Im Portal** | Product Owner, Support, QA, Stakeholder | Das gesamte Produkthandbuch wie eine Dokumentation durchsuchen, filtern und bearbeiten und Verknüpfungen von Abläufen über Regeln bis zu gemeinsam genutztem Code und Tests folgen. |
| 🤖 **In deinem Programmierassistenten** | Codex, Claude Code, Gemini CLI | Ein integrierter, schreibgeschützter MCP-Server liefert eine kurze Zusammenfassung: die relevanten Regeln, Ausnahmen, Lücken, Codepfade und den nächsten auszuführenden Test. |

**Ein Eintrag, eine Identität, drei Leser.** Product Owner, Entwicklerin und Agent landen von derselben Ansicht aus bei derselben Regel und derselben bekannten Lücke. So können alle auf dieselbe Aktion zeigen und mit denselben Worten darüber sprechen.

### Warum das besser ist als ein Ordner voller Kontextdateien

| | Verstreutes Markdown und HTML | Contexture |
|---|---|---|
| **Struktur** | Freie Prosa, jeder schreibt anders | Typisierte, verknüpfte Einträge mit stabilen IDs |
| **Antworten finden** | Grep, überfliegen und hoffen | Suche per Frage in Alltagssprache, Regel-ID, Seitenadresse oder Dateipfad |
| **Für Menschen lesbar** | Nur, wenn man weiß, wo man suchen muss | Ein Portal plus Hinweise direkt in der Ansicht, die du schon kennst |
| **Kontext für Agenten** | Ganze Dateien, verschwendete Tokens | Eine gezielte Zusammenfassung, vollständige Belege auf Abruf |
| **Beschlossen vs. gebaut vs. getestet** | In einem Absatz vermischt | Drei getrennte Fakten – eine freigegebene Regel kann trotzdem einen fehlschlagenden Test zeigen |
| **Fehlendes Wissen** | Unsichtbar | Klar als „noch nicht dokumentiert“ markiert und nie mit Vermutungen aufgefüllt |
| **Aktuell bleiben** | Driftet unbemerkt ab | Optionale Aktualisierung nach jedem Commit; Widersprüche landen in einem Prüfeingang |
| **Veraltete Informationen** | Der nächste Agent hält sie für die Wahrheit | Belege werden erneut geprüft, wenn sich ihre Quelle ändert, und ein Mensch klärt die Abweichung |
| **Kritische Regeln** | Ein weiterer Absatz, den jeder überschreiben kann | Sperrbar, mit signierter Freigabe durch einen Menschen, bevor ein Agent sie ändert |
| **KI-Arbeit prüfen** | Das Diff lesen und die Absicht erraten | Der Vorschlag sagt, was sich ändert, warum und wen es betrifft |

## So funktioniert es

1. **Installieren** – mit einem Befehl im Repository deiner App. Contexture betreibt Portal und API lokal in Docker und registriert das Plugin bei deinem Programmierassistenten.
2. **Dokumentieren.** Bitte deinen Agenten, eine Aktion, eine Ansicht oder einen ganzen Bereich zu dokumentieren. Er verfolgt die Oberfläche bis ins Backend, findet die Tests und schlägt Einträge vor. Du prüfst sie, bevor etwas geschrieben wird.
3. **Committen.** Einträge sind JSON-Dateien unter `contexture/` in deinem Repository. So wird Wissen zusammen mit dem Code, den es beschreibt, geprüft, versioniert und verzweigt. Geheimnisse oder Kundendaten gehören nicht hinein.
4. **Überall nutzen.** Hinweise im Entwicklungs-Build einschalten, im Portal stöbern und jede Agentensitzung über MCP eine gezielte Zusammenfassung abrufen lassen.
5. **Lebendig halten.** Wenn sich das Produkt ändert, aktualisieren Agenten nur die Einträge, die ihr Diff berührt. Widersprüche zwischen App und Handbuch gehen in die Prüfung, und ein Mensch entscheidet. **Agenten können niemals eine Geschäftsregel freigeben.**

Contexture arbeitet **lokal** und mit **jedem Stack**: Der Inspektor ist reines JavaScript über HTML, wird nur in Entwicklungs-Builds geladen und landet nie in der Produktion. Ohne laufendes Contexture funktioniert deine App genau wie zuvor.

## In drei Schritten loslegen

Contexture wird in **das Git-Repository deiner Anwendung** installiert. Dieses Repository musst du nicht klonen.

**Du brauchst:** Node.js 22.14+, Docker (Compose v2), Git und optional ein angemeldetes Codex, Claude Code oder Gemini CLI für die Agentenunterstützung.

**1. Installieren.** Im Stammverzeichnis deiner App, bei laufendem Docker:

```bash
npx @solo812/contexture install
```

Drücke die Eingabetaste, um den Ordnernamen als App-Namen zu übernehmen. Sobald **ready at http://127.0.0.1:4780** erscheint, öffne diese Adresse.

**2. Prüfen.**

```bash
npx @solo812/contexture doctor
```

**3. Die erste Funktion dokumentieren.** Öffne deinen Programmierassistenten im App-Repository neu und frage:

```text
Dokumentiere mit Contexture die Aktion „Save booking“. Verfolge den Button bis
ins Backend und finde die Tests, die ihn abdecken. Zeig mir die vorgeschlagenen
Änderungen, bevor du etwas schreibst.
```

Prüfe die Einträge, committe `contexture/`, und deine Teamkollegen erhalten mit demselben Befehl dasselbe Handbuch.

[Vollständige Installationsanleitung](../get-started/de.md) · [Installation ohne npm](../manual-install.md) · [Starten, stoppen und aktualisieren](../operations.md) · [Fieldwork-Demo ausprobieren](../../examples/monorepo/README.md#run-the-whole-example) · [Entwicklerhandbuch](../../contexture-developer-guide.md)

## Sehen, was eine Aktion bewirkt

In diesem fiktiven Beispiel möchte ein Käufer morgen um 10 Uhr ein Haus besichtigen. Jetzt ist es heute 10 Uhr. **Warum kann der Makler diesen Termin nicht buchen?**

Mit dem Schalter **blendest du Kontexthinweise ein oder aus**. Fahre über die Angebotsliste, um die Regeln für die ganze Gruppe zu sehen, oder untersuche **Schedule a showing** auf einer einzelnen Karte. Der Inspektor nennt die Regel **Minimum notice**, zeigt, dass Produkt und Regel sich widersprechen, und verlinkt auf Code und Tests.

<p align="center">
  <a href="../../assets/screenshots/oceanside-real-estate-inspector.png"><img src="../../assets/screenshots/oceanside-real-estate-inspector.png" width="720" alt="Illustration mit Contexture-Markierungen an Navigation, Suche, der Angebotsliste und jedem der drei Häuser. Der Inspektor erklärt die 24-Stunden-Vorlaufregel."></a>
</p>

<p align="center"><sub>Diese Illustration zeigt alle Inspektionspunkte gleichzeitig. In der App erscheint jedes Symbol beim Darüberfahren. Wähle das Bild aus, um es zu vergrößern.</sub></p>

### Was prüft der Server?

Der Kalender kann einen gültigen Termin ausblenden, bevor der Server eine Anfrage erhält. Die Regel **Minimum notice** verknüpft den fehlenden Termin mit dem Buchungscode und den Tests.

<p align="center">
  <a href="https://contexture.tools/showcases/#a-showing-exactly-24-hours-away"><img src="../../assets/screenshots/oceanside-real-estate-backend.png" width="720" alt="Die Buchungs-API lehnt 23 Stunden Vorlauf mit HTTP 422 ab und akzeptiert genau 24 Stunden mit HTTP 200."></a>
</p>

Die Buchungs-API lehnt 23 Stunden Vorlauf mit HTTP 422 ab und akzeptiert genau 24 Stunden mit HTTP 200.

[Alle drei Termine ausprobieren](https://contexture.tools/showcases/#a-showing-exactly-24-hours-away) · Code ansehen [Node](../../examples/real-estate/apps/node/api/tours.mjs) / [Python](../../examples/real-estate/apps/python/tours.py) · [Grenzwerttest](../../tests/consumer-journey.test.mjs)

## Die wichtigen Regeln schützen

Die meisten Regeln sollen leicht änderbar bleiben. Einige wenige dürfen sich nie aus Versehen ändern. Diese **sperrst** du. Ab dann wird jede Änderung eines Agenten an der Regel oder an den Dateien, die sie umsetzen, gestoppt, und der Agent schlägt die Änderung stattdessen vor. Ein Mensch liest den Vorschlag in der Sprache des Geschäfts und gibt ihn frei oder lehnt ihn ab.

Eine entsperrte Regel bleibt in Bewegung. Der Agent ändert sie nach Bedarf, der neue Wortlaut wird als Revision der Regel festgehalten, und du prüfst ihn später unter **Review changes**, mit aktuellem und vorgeschlagenem Wortlaut nebeneinander.

<p align="center">
  <a href="../../assets/diagrams/rule-protection.svg"><img src="../../assets/diagrams/rule-protection.svg" width="820" alt="Ein Agent versucht, eine gesperrte Regel oder eine Datei zu ändern, die sie umsetzt. Die Änderung wird gestoppt, und der Agent erhält einen Link zur Prüfung der Regel. Der Agent schlägt vor, was sich ändert, warum und wen es betrifft. Ein Mensch gibt frei oder lehnt ab und signiert mit einem privaten Passcode. Freigegebene Arbeit läuft bis zu 24 Stunden weiter, und CI kann das Ergebnis prüfen. Ist die Regel entsperrt, läuft die Änderung weiter, der neue Wortlaut wird mit Begründung festgehalten, und der Verantwortliche vergleicht später den aktuellen und den vorgeschlagenen Wortlaut unter Review changes."></a>
</p>

**Nur gesperrte Regeln brauchen eine Freigabe.** Mit **Lock** schützt du eine Regel vor versehentlichen Änderungen. Mit **Unlock** kann sie sich weiterentwickeln. Für keine der beiden Aktionen ist ein Passcode nötig.

Bei Änderungen an geschützten Dateien hält der Agent an. Prüfe den Vergleich und die Folgen, bevor du die Änderung genehmigst oder ablehnst. [Oceanside Realty · Docker Compose](../../examples/real-estate/README.md)

<a href="../../assets/screenshots/oceanside-realty-review.png"><img alt="Regelprüfung" src="../../assets/screenshots/oceanside-realty-review.png" width="350"></a>
<a href="../../assets/screenshots/oceanside-realty-map.png"><img alt="Produktkarte" src="../../assets/screenshots/oceanside-realty-map.png" width="350"></a>
<a href="../../assets/screenshots/oceanside-realty-rule.png"><img alt="Gesperrte Geschäftsregel" src="../../assets/screenshots/oceanside-realty-rule.png" width="350"></a>

<a href="../../assets/screenshots/oceanside-realty-blade.png"><img alt="Inspektor" src="../../assets/screenshots/oceanside-realty-blade.png" width="350"></a>
<a href="../../assets/screenshots/oceanside-realty-generated.png"><img alt="Testfälle" src="../../assets/screenshots/oceanside-realty-generated.png" width="350"></a>

## Ein Blick ins Contexture-Portal

Der Inspektor beantwortet Fragen, während du die App benutzt. Im Portal formulierst du die Regeln, siehst, wo sie gelten, und prüfst vorgeschlagene Änderungen. Wähle einen Screenshot aus, um ihn zu vergrößern.

### Die Regel hinter einem Ablauf finden

Filtere unter **Business Operations** nach Funktionsbereich, Rolle oder Ansicht, um **Book a visit** zu finden. Öffne **Minimum notice** unter **Business rules**, um den freigegebenen Wortlaut und alle Abläufe zu sehen, für die die Regel gilt.

<p align="center">
  <a href="../../assets/screenshots/oceanside-real-estate-operations.png"><img src="../../assets/screenshots/oceanside-real-estate-operations.png" width="350" alt="Oceanside Real Estate · Geschäftsabläufe"></a>
  <a href="../../assets/screenshots/oceanside-real-estate-business-rules.png"><img src="../../assets/screenshots/oceanside-real-estate-business-rules.png" width="350" alt="Oceanside Real Estate · Geschäftsregeln"></a><br>
  <sub>Geschäftsabläufe &nbsp; · &nbsp; Geschäftsregeln</sub>
</p>

### Sehen, was eine Änderung noch betrifft

**Screens and placements** verbindet **My listings** mit dem Buchungsablauf. **Feature explorer** zeigt, dass Planen und Verschieben dieselben zwei Regeln nutzen. Eine Änderung der Vorlaufzeit braucht also Tests für beides.

<p align="center">
  <a href="../../assets/screenshots/oceanside-real-estate-screens.png"><img src="../../assets/screenshots/oceanside-real-estate-screens.png" width="350" alt="Oceanside Real Estate · Ansichten und Platzierungen"></a>
  <a href="../../assets/screenshots/oceanside-real-estate-features.png"><img src="../../assets/screenshots/oceanside-real-estate-features.png" width="350" alt="Oceanside Real Estate · Funktionsübersicht"></a><br>
  <sub>Ansichten und Platzierungen &nbsp; · &nbsp; Funktionsübersicht</sub>
</p>

### Einen Agenten eine Änderung prüfen lassen

Formuliere unter **Agent tasks** eine Frage zur Verkürzung der Vorlaufzeit und hänge den Eintrag **Minimum notice** an, damit seine Belege einfließen. Mit einem konfigurierten Anbieter führst du die Aufgabe einmalig oder bei jeder Änderung des Eintrags aus und prüfst dann das Ergebnis.

<p align="center">
  <a href="../../assets/screenshots/oceanside-real-estate-tasks.png"><img src="../../assets/screenshots/oceanside-real-estate-tasks.png" width="460" alt="Oceanside Real Estate · Aufgaben für Agenten"></a><br>
  <sub>Aufgaben für Agenten</sub>
</p>

### Dein Agent ist schon im Bilde

Das Plugin startet einen lokalen, schreibgeschützten [Model-Context-Protocol-Server (MCP)](../../contexture-developer-guide.md#cli-mcp-and-http-reference). Frag deinen Programmierassistenten:

> *Welche Funktionen nutzen die Regel zur Mindestvorlaufzeit, und welche Tests decken sie ab?*

Er findet die relevanten Einträge, Codeauszüge und Testbelege selbst – ohne dass du Dateien zusammensuchen und in einen Prompt kopieren musst. Menschen verwalten Einträge und prüfen Änderungen im Portal.

## Dokumentation, die sich selbst weiterentwickelt

Angenommen, das Team verkürzt die Mindestvorlaufzeit von 24 auf 12 Stunden. Ein Product Owner aktualisiert **Minimum notice** ein einziges Mal. Wer **Schedule a showing** oder **Reschedule a showing** öffnet, folgt der Verknüpfung zu derselben Entscheidung. Eine Entwicklerin prüft beide Kalender, und ein Programmierassistent schlägt anhand dieser Regel Tests für die neue Grenze vor.

Mit aktivierter automatischer Aktualisierung bringt jeder Commit die Verknüpfungen zwischen Regeln, Code und Tests auf den neuesten Stand. Widersprechen sich App und Handbuch, kann jeder, der die Funktion untersucht, die Abweichung zur Prüfung melden. Das Team entscheidet, ob sich das Verhalten oder die Regel ändert.

## Was enthalten ist

### Für Product Owner, Stakeholder und nicht-technische Teams

All das wird direkt im Produkt erstellt und verwaltet. Ganz ohne Code.

| Funktion | Dein Gewinn |
|---|---|
| **Funktionsbereiche und Funktionen** | Zusammengehörige Funktionen bündeln und sehen, wo sie genutzt werden. |
| **Geschäftsabläufe** | Jeden Ablauf beschreiben: wer ihn ausführt, wie er beginnt, endet und scheitert. |
| **Geschäftsregeln** | Eine Regel einmal unter einer stabilen ID formulieren und mit jeder Funktion verknüpfen, für die sie gilt. |
| **Regelsperren und Freigaben** | Eine kritische Regel sperren und jede vorgeschlagene Änderung mit einer signierten Entscheidung und einem Verlauf freigeben oder ablehnen. |
| **Integrationen von Drittanbietern** | Erklären, welche Daten ein Dienst erhält und was passiert, wenn er ausfällt. |
| **Ansichten und Berechnungen** | Wissen, wozu jede Seite und jeder Tab dient und wie jede Zahl darauf zustande kommt. |
| **Kontexthinweise in der App** | Hinweise einschalten und die Regeln hinter einer Ansicht, einem Abschnitt oder einem Button sehen. |
| **Prüfeingang** | Gemeldetes Verhalten mit der vereinbarten Regel vergleichen und den genauen Wortlaut einer Änderung freigeben. |
| **Lücken, To-dos und Ideen** | Offene Fragen bei der Funktion festhalten, zu der sie gehören – nicht in einem separaten Tracker, den niemand liest. |

### Für Entwickler und Programmierassistenten

| Funktion | Dein Gewinn |
|---|---|
| **Freigegebene Regeln als Ausgangspunkt** | Agenten starten bei freigegebenen Regeln und bekannten Ausnahmen, statt aus dem Code zu raten. |
| **Integrierter MCP-Server** | Agenten durchsuchen den aktuellen Arbeitsbereich per Frage, Regel-ID, Seitenadresse oder Dateipfad. |
| **Gemeinsamer Agentenkontext** | Codex, Claude Code und Gemini CLI erhalten dieselben Entscheidungen, Quellverweise und Tests. |
| **Schutz vor dem Bearbeiten** | Schreibt ein unterstützter Agent in die Dateien einer gesperrten Regel, wird er gestoppt und erhält einen Link zur Prüfung. Ein Release-Audit erkennt, was ein lokaler Hook übersieht. |
| **Entwicklungs-Inspektor** | Eine Seite, Ansicht, Komponente oder einen Bereich bis zu Regeln, Aufrufpfad und Tests zurückverfolgen, während du die App benutzt. |
| **Automatische Dokumentation** | Den optionalen [Post-Commit-Hook](../../contexture-developer-guide.md#plugin-and-skills-index) aktivieren, um die [Referenzdokumentation](../../contexture-developer-guide.md#what-every-refresh-generates) nach jedem Commit zu aktualisieren. |
| **Architektur- und Sequenzdiagramme** | Die Systemstruktur erkunden und Diagramme aus dokumentierten Schritten und verfolgten Aufrufen erzeugen. |
| **Auswirkungen von Änderungen** | Jede Funktion sehen, die eine gemeinsam genutzte Funktion aufruft, bevor du sie änderst. |
| **Testabdeckung** | Sehen, welche Regeln Tests haben und wo eine Regression unbemerkt bleiben könnte. |
| **Aufgaben für Agenten** | Mit einem konfigurierten Anbieter Analysen auf Abruf anfordern oder automatisch, wenn sich ein Eintrag ändert. |

### Vom einzelnen Entwickler bis zur großen Organisation

| Wer es nutzt | Wie gemeinsamer Kontext hilft |
|---|---|
| **Einzelentwickler** | Dort weitermachen, wo du aufgehört hast – auch in einer brandneuen KI-Sitzung. Deine Entscheidungen und Tests bleiben beim Code. |
| **Kleines Team** | Produkt, Entwicklung und Support erhalten einen gemeinsamen Ort, um erwartetes Verhalten nachzuschlagen und widersprüchliche Meldungen zu klären. |
| **Große Organisation** | Die Regeln jedes Produkts getrennt halten, gemeinsam genutzten Code über Funktionen hinweg verfolgen und neue Teams mit versionierten Handbüchern in Git einarbeiten. |

## Contexture wird mit Contexture entwickelt

Die Entwicklung von Contexture läuft unter einer eigenen Contexture-Instanz. Das Produkthandbuch unter [`contexture/`](../../contexture/products/contexture/) enthält die Regeln, Funktionen, Tests und Entscheidungen zu diesem Code, und Programmierassistenten schlagen dort nach, bevor sie etwas ändern. Eine gesperrte Regel stoppt Änderungen am Code, der sie umsetzt, bis der Verantwortliche sie freigibt. Umsetzungsentscheidungen werden festgehalten, damit der Verantwortliche sie später prüfen kann.

## Mitwirken

**PRs willkommen!** Wenn du schon einmal einen ganzen Nachmittag an eine veraltete Kontextdatei verloren hast, hilf uns, etwas Besseres zu bauen.

- 🐛 Einen Fehler gefunden? [Eröffne ein Issue](https://github.com/solo812/Contexture/issues/new/choose) mit einer kleinen Reproduktion auf Basis fiktiver Daten.
- 💡 Eine Idee? Starte einen Thread in den [Discussions](https://github.com/solo812/Contexture/discussions) oder sag Hallo auf [Discord](https://discord.gg/JH9fq9tNr).
- 🔧 Bereit zum Programmieren? Lies [CONTRIBUTING.md](../../CONTRIBUTING.md), such dir ein Issue aus und öffne einen Pull Request gegen `main`. Dokumentation, Übersetzungen, Beispiele und neue Stack-Integrationen sind ideale erste Beiträge.

[Eine Frage stellen](https://github.com/solo812/Contexture/discussions) · [Sicherheitsproblem melden](../../SECURITY.md) · [Releases](https://github.com/solo812/Contexture/releases)

---

<p align="center"><sub>© 2026 solo812 · <a href="../../LICENSE">AGPL-3.0-only</a></sub></p>
<p align="center"><sub>Für kommerzielle Lizenzen, Partnerschaften oder andere geschäftliche Anfragen schreib an <a href="mailto:contexture812@gmail.com">contexture812@gmail.com</a>.</sub></p>
