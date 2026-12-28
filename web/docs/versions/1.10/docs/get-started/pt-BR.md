# Primeiros passos com o Contexture

Abra o terminal na raiz Git da sua aplicação no macOS ou Linux. Você precisa de Git, Node.js 22.14 ou superior, npm, curl, tar e Docker com Compose v2+.

[English](README.md) · [Español](es.md) · **Português (Brasil)** · [Français](fr.md) · [Deutsch](de.md) · [日本語](ja.md) · [简体中文](zh-CN.md)

## 1. Confira o ambiente

```bash
git rev-parse --show-toplevel
node --version
npm --version
docker compose version
docker info --format '{{.ServerVersion}}'
```

## 2. Instale o Contexture

Use a versão definida pela equipe ou, se não houver uma, a versão estável mais recente.

```bash
npx @solo812/contexture up
```

Para escolher uma versão específica, substitua `x.x` pela versão publicada e use este comando no lugar do anterior.

```bash
npx @solo812/contexture install x.x
```

Com `install`, quando solicitado, digite `helloworld` ou o nome do projeto. Abra o endereço local indicado em um computador confiável de uso individual.

## 3. Verifique a instalação

```bash
npx @solo812/contexture status
npx @solo812/contexture doctor
```

`Atlas, API, handbook and private schema checks passed`

## 4. Documente uma funcionalidade

Abra o Codex, Claude Code ou Gemini CLI no projeto. Confira o escopo em `contexture/manifest.json` antes de enviar o pedido.

```text
Use o Contexture para rastrear uma ação da interface até os testes. Mostre as alterações propostas antes de gravar arquivos.
```

[Fieldwork](../../examples/monorepo/README.md) · [Docker Compose (EN)](../manual-install.md) · [CLI (EN)](../operations.md)
