# Erste Schritte mit Contexture

Öffne ein Terminal im Git-Stammverzeichnis deiner Anwendung unter macOS oder Linux. Du brauchst Git, Node.js ab 22.14, npm, curl, tar und Docker mit Compose v2+.

[English](README.md) · [Español](es.md) · [Português (Brasil)](pt-BR.md) · [Français](fr.md) · **Deutsch** · [日本語](ja.md) · [简体中文](zh-CN.md)

## 1. Umgebung prüfen

```bash
git rev-parse --show-toplevel
node --version
npm --version
docker compose version
docker info --format '{{.ServerVersion}}'
```

## 2. Contexture installieren

Verwende die vom Team festgelegte Version oder die neueste stabile Version, falls keine festgelegt ist.

```bash
npx @solo812/contexture up
```

Für eine bestimmte Version ersetze `x.x` durch die veröffentlichte Versionsnummer und führe stattdessen diesen Befehl aus.

```bash
npx @solo812/contexture install x.x
```

Gib bei `install` auf Nachfrage `helloworld` oder deinen Projektnamen ein. Öffne die angezeigte lokale Adresse nur auf einem vertrauenswürdigen Einzelplatzrechner.

## 3. Installation prüfen

```bash
npx @solo812/contexture status
npx @solo812/contexture doctor
```

`Atlas, API, handbook and private schema checks passed`

## 4. Eine Funktion dokumentieren

Öffne Codex, Claude Code oder Gemini CLI im Projekt. Prüfe vor der Anfrage den Umfang in `contexture/manifest.json`.

```text
Verfolge mit Contexture eine Aktion von der Oberfläche bis zu den Tests. Zeige mir die vorgeschlagenen Änderungen, bevor du Dateien schreibst.
```

[Fieldwork](../../examples/monorepo/README.md) · [Docker Compose (EN)](../manual-install.md) · [CLI (EN)](../operations.md)
