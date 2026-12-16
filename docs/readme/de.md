<p align="center"><img src="../../plugins/contexture/skills/setup/inspector/contexture-inspect.svg" width="60" height="60" alt=""></p>
<h1 align="center">Contexture</h1>
<p align="center"><strong>Ist das ein Fehler oder soll das so sein?</strong></p>
<p align="center">
  <a href="https://discord.gg/JH9fq9tNr"><img alt="Discord beitreten" src="https://img.shields.io/badge/Discord-5865F2?style=for-the-badge&amp;logo=discord&amp;logoColor=white" height="36"></a>
</p>

<p align="center">
  <sub><a href="../../README.md">English</a> · <a href="es.md">Español</a> · <a href="pt-BR.md">Português (Brasil)</a> · <a href="fr.md">Français</a> · <strong>Deutsch</strong> · <a href="ja.md">日本語</a> · <a href="zh-CN.md">简体中文</a></sub>
</p>

Für eine einzige Supportanfrage suchst du die Entscheidung in einem alten Ticket, liest den Code und fragst nach, was getestet wurde. Contexture verknüpft die Regeln einer Funktion mit der Oberfläche, dem Code und den Tests. Das durchsuchbare Produkthandbuch liegt im Git-Repository deiner Anwendung.

**Darf der Support genau 500 Dollar erstatten?** In diesem fiktiven Beispiel erlaubt die Regel die Erstattung. Der Code verlangt jedoch eine Freigabe. Kein Test prüft den exakten Grenzwert.

![Der Explorer zeigt die Abweichung an der Erstattungsgrenze.](../../assets/screenshots/explorer-desktop.png)

**Was würde sich bei einem Limit von 750 Dollar ändern?** Unter **View impact** siehst du den heutigen Fehler bei genau 500 Dollar und die Fälle, die sich durch die neue Regel ändern würden. Die Vorschau ändert nichts an der Anwendung.

![Vergleich der aktuellen Regel mit dem Code und dem vorgeschlagenen Limit.](../../assets/screenshots/explorer-impact.png)

## [Erste Schritte mit Contexture](../get-started/de.md)

Fieldwork läuft mit fiktiven Daten und braucht weder einen Assistenten noch einen API-Schlüssel. Das Beispiel versendet keine E-Mails und verarbeitet keine Zahlungen.

Starte im Stammverzeichnis von Contexture das Beispiel mit Docker Compose v2 und prüfe beide Produkte.

```sh
cd examples/monorepo
docker compose up --build --wait
docker compose exec -T contexture node /verify.mjs
```

[Dispatch](http://127.0.0.1:24880/dispatch) · [Billing](http://127.0.0.1:24880/billing)

Klicke auf **Save visit** und drücke bei fokussierter Schaltfläche **Alt + Shift + C**. Der Besuch wird gespeichert. Ohne Ansprechpartner vor Ort entfällt die Bestätigung. Wähle mit denselben Kontakten **Record payment**. Der Beleg kommt in die Warteschlange, weil der Rechnungskontakt bestätigt ist.

![Eine Entscheidung nachvollziehen](../../assets/screenshots/fieldwork-dispatch.png)

![Der Inspektor in Billing zeigt, warum der Beleg für den bestätigten Rechnungskontakt in die Warteschlange kommt.](../../assets/screenshots/fieldwork-billing.png)

Beende das Beispiel im selben Verzeichnis. Änderungen bleiben in den Volumes erhalten. `docker compose down`

## Welche anderen Funktionen wären betroffen?

In diesem weiteren fiktiven Beispiel verwenden 52 Funktionen denselben Code für Benachrichtigungen. Wer einen Termin vereinbart, kann eine Bestätigung auslösen. Eine Absage muss auch bereits vorgemerkte Erinnerungen stoppen.

![Funktionen gruppiert nach den Regeln für Benachrichtigungen.](../../assets/screenshots/explorer-callers.png)

## Was prüft der Test?

In Dispatch prüft der Test, ob der Besuch mit einer Warnung gespeichert wird. **Not run** bedeutet, dass für diese Version noch kein Ergebnis vorliegt.

![Der Test zeigt die Kontaktdaten, die Aktion und die Prüfung im Code.](../../assets/screenshots/fieldwork-test.png)

Mit **Report & investigate** leitest du den Fall an die Produktverantwortlichen weiter. Sie sehen die aktuelle Regel und die offenen Prüfungen.

![Die Meldung zur Besuchsbestätigung wartet auf eine Entscheidung.](../../assets/screenshots/fieldwork-review.png)

## Programmierassistent auswählen

Das Beispiel funktioniert ohne Assistenten. Installiere für deine Anwendung die CLI von Codex oder Claude Code und melde dich an. Verwende `$contexture:setup` in Codex oder `/contexture:contexture` in Claude Code. Installiere für beide Clients beide CLIs und entferne `--codex-only`.

```text
Verfolge mit Contexture, wie eine Buchung gespeichert wird. Zeige die Regel, den Code und den Test für den Fehlerfall. Nenne offene Fragen, ohne Dateien zu ändern.
```

Folge der [Installationsanleitung](../get-started/de.md), um deine Anwendung zu verbinden. Alle mit Zugriff auf das Repository können die in Git gespeicherten Einträge und Codeauszüge lesen.

## Anleitungen und Ressourcen

[Erste Schritte mit Contexture](../get-started/de.md) · [Fieldwork](../../examples/monorepo/README.md) · [CLI / MCP](../../contexture-developer-guide.md#cli-mcp-and-http-reference) · [GitHub Releases](https://github.com/solo812/Contexture/releases) · [Contexture Internal Use License](../../LICENSE)

Stelle Fragen in Discussions und melde reproduzierbare Fehler über Issues. Auf der [Discord-Seite](../community.md#discord) findest du die Einladung und die Kanäle.

[GitHub Discussions](https://github.com/solo812/Contexture/discussions) · [Issues](https://github.com/solo812/Contexture/issues/new/choose) · [CONTRIBUTING](../../CONTRIBUTING.md) · [SECURITY](../../SECURITY.md)
