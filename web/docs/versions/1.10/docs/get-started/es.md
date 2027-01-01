# Primeros pasos con Contexture

Abre la raíz Git de tu aplicación en macOS o Linux. Necesitas Git, Node.js 22.14 o posterior, npm, curl, tar y Docker con Compose v2+.

[English](README.md) · **Español** · [Português (Brasil)](pt-BR.md) · [Français](fr.md) · [Deutsch](de.md) · [日本語](ja.md) · [简体中文](zh-CN.md)

## 1. Comprueba el entorno

```bash
git rev-parse --show-toplevel
node --version
npm --version
docker compose version
docker info --format '{{.ServerVersion}}'
```

## 2. Instala Contexture

Usa la versión del equipo o, si no hay una fijada, la última versión estable.

```bash
npx @solo812/contexture up
```

Para elegir otra versión, sustituye `x.x` por la etiqueta publicada y ejecuta este comando en su lugar.

```bash
npx @solo812/contexture install x.x
```

Con `install`, cuando se te pida el nombre de la aplicación, escribe `helloworld` o el nombre de tu proyecto. Abre la dirección local que aparece en la terminal. Solo debes usarla en un equipo de confianza con un único usuario.

## 3. Verifica la instalación

```bash
npx @solo812/contexture status
npx @solo812/contexture doctor
```

`Atlas, API, handbook and private schema checks passed`

## 4. Documenta una función

Abre Codex, Claude Code o Gemini CLI en tu proyecto. Revisa el alcance en `contexture/manifest.json` antes de enviar esta petición.

```text
Usa Contexture para rastrear una acción desde la interfaz hasta las pruebas. Muéstrame los cambios propuestos antes de escribir archivos.
```

[Fieldwork](../../examples/monorepo/README.md) · [Docker Compose (EN)](../manual-install.md) · [CLI (EN)](../operations.md)
