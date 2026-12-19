# Erste Schritte mit Contexture

Contexture speichert das Produkthandbuch im Git-Repository deiner Anwendung. Vergleiche Entscheidungen, Code und Tests im Portal, in der Anwendung oder mit einem Assistenten. Fieldwork verwendet fiktive Daten, versendet keine E-Mails und verarbeitet keine echten Zahlungen.

[English](README.md) · [Español](es.md) · [Português (Brasil)](pt-BR.md) · [Français](fr.md) · **Deutsch** · [日本語](ja.md) · [简体中文](zh-CN.md)

## 1. Rechner vorbereiten

Öffne ein Terminal mit Git und Zugriff auf das Repository. Für die Anwendungen brauchst du Docker mit BuildKit und Compose v2. Wenn du bereits einen Klon hast, beginne im Stammverzeichnis von Contexture.

```sh
git clone https://github.com/solo812/Contexture.git
cd Contexture
```

Ohne Docker kannst du mit Node.js ab 22.14 beide Handbücher prüfen. Die Tests sollten erfolgreich sein und beide Produkte keine Änderungen melden. Das Portal startet dabei nicht.

```sh
(cd examples/monorepo && node --test apps/*/Features/*/tests/*.test.mjs && node scripts/prepare.mjs)
```

## 2. Fieldwork starten

Starte im Stammverzeichnis von Contexture das Beispiel mit Docker Compose v2 und prüfe beide Produkte.

```sh
cd examples/monorepo
docker compose up --build --wait
docker compose exec -T contexture node /verify.mjs
```

## 3. Eine Entscheidung nachvollziehen

1. [Dispatch](http://127.0.0.1:24880/dispatch) — Klicke auf **Save visit** und drücke bei fokussierter Schaltfläche **Alt + Shift + C**. Der Besuch wird gespeichert. Ohne Ansprechpartner vor Ort entfällt die Bestätigung.
2. [Billing](http://127.0.0.1:24880/billing) — Wähle mit denselben Kontakten **Record payment**. Der Beleg kommt in die Warteschlange, weil der Rechnungskontakt bestätigt ist.

![Eine Entscheidung nachvollziehen](../../assets/screenshots/fieldwork-dispatch.png)

[Product explorer](http://127.0.0.1:24881/) — Wähle Dispatch oder Billing.

Beende das Beispiel im selben Verzeichnis. Änderungen bleiben in den Volumes erhalten.

```sh
docker compose down
cd ../..
```

## 4. Programmierassistent auswählen

Das Beispiel funktioniert ohne Assistenten. Installiere für deine Anwendung die CLI von Codex oder Claude Code und melde dich an. Verwende `$contexture:setup` in Codex oder `/contexture:contexture` in Claude Code. Installiere für beide Clients beide CLIs und entferne `--codex-only`.

## 5. Eigene Anwendung verbinden

Du brauchst Node.js 22.14+, npm, Python 3, Rust 1.92+, Cargo und einen Linker. Ersetze vom Contexture-Stammverzeichnis aus den Pfad durch das Stammverzeichnis eines anderen vertrauenswürdigen Git-Repositorys mit mindestens einem Commit.

```sh
CTX="$PWD"
APP="/absolute/path/to/your-app"
export CONTEXTURE_HOST_ROOT="$APP"
git -C "$APP" rev-parse --show-toplevel
```

Prüfe das Stammverzeichnis. Passe die Schlüssel und Ordner `src` und `tests` an. Der Befehl schreibt nach `contexture/`. Wer Zugriff auf das Repository hat, kann die in Git gespeicherten Einträge lesen.

```sh
node "$CTX/plugins/contexture/skills/contexture-maintain/scripts/apply.mjs" \
  --root "$APP" --repo my-suite --product bookings --include src --include tests
"$CTX/contexture.rebuild.sh" --dry-run
```

Prüfe den Plan und wähle nativen Betrieb oder Docker. Speichere private Daten außerhalb von Git. Kontrolliere das Produkt und stelle dem Assistenten die Frage im Chat.

```sh
"$CTX/contexture.rebuild.sh" --setup --codex-only
cd "$APP"
export CONTEXTURE_PRODUCT=bookings
"$HOME/.config/contexture/bin/contexture" status --root "$APP"
```

**Codex / Claude Code**

```text
Verfolge mit Contexture, wie eine Buchung gespeichert wird. Zeige die Regel, den Code und den Test für den Fehlerfall. Nenne offene Fragen, ohne Dateien zu ändern.
```

## Hilfe

Bei Startproblemen hilft `docker compose ps -a` unter `examples/monorepo`. Setze bei belegten Ports vor dem Start `FIELDWORK_APP_PORT` und `FIELDWORK_PORT`.

Stelle Fragen in Discussions und melde reproduzierbare Fehler über Issues. Auf der [Discord-Seite](../community.md#discord) findest du die Einladung und die Kanäle.

[Anleitungen und Ressourcen](../README.md) · [Fieldwork](../../examples/monorepo/README.md) · [GitHub Discussions](https://github.com/solo812/Contexture/discussions)
