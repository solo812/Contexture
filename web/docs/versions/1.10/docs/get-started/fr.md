# Premiers pas avec Contexture

Ouvrez un terminal à la racine Git de votre application sous macOS ou Linux. Prévoyez Git, Node.js 22.14 ou plus récent, npm, curl, tar et Docker avec Compose v2+.

[English](README.md) · [Español](es.md) · [Português (Brasil)](pt-BR.md) · **Français** · [Deutsch](de.md) · [日本語](ja.md) · [简体中文](zh-CN.md)

## 1. Vérifier les prérequis

```bash
git rev-parse --show-toplevel
node --version
npm --version
docker compose version
docker info --format '{{.ServerVersion}}'
```

## 2. Installer Contexture

Utilisez la version choisie par votre équipe ou, à défaut, la dernière version stable.

```bash
npx @solo812/contexture up
```

Pour choisir une version précise, remplacez `x.x` par la version publiée et lancez cette commande à la place.

```bash
npx @solo812/contexture install x.x
```

Avec `install`, à la demande du nom de l’application, entrez `helloworld` ou le nom du projet. Ouvrez l’adresse locale indiquée sur un poste de confiance réservé à votre usage.

## 3. Vérifier les services

```bash
npx @solo812/contexture status
npx @solo812/contexture doctor
```

`Atlas, API, handbook and private schema checks passed`

## 4. Documenter une fonctionnalité

Ouvrez Codex, Claude Code ou Gemini CLI dans le projet. Vérifiez le périmètre dans `contexture/manifest.json` avant cette demande.

```text
Avec Contexture, suis une action depuis l’interface jusqu’aux tests. Montre-moi les modifications proposées avant d’écrire les fichiers.
```

[Fieldwork](../../examples/monorepo/README.md) · [Docker Compose (EN)](../manual-install.md) · [CLI (EN)](../operations.md)
