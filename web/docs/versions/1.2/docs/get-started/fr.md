# Premiers pas avec Contexture

Contexture conserve le manuel du produit dans le dépôt Git de l’application. Comparez les décisions, le code et les tests depuis le portail, l’application ou un assistant. Fieldwork utilise des données fictives, sans envoi de courriel ni paiement réel.

[English](README.md) · [Español](es.md) · [Português (Brasil)](pt-BR.md) · **Français** · [Deutsch](de.md) · [日本語](ja.md) · [简体中文](zh-CN.md)

## 1. Préparer son ordinateur

Ouvrez un terminal avec Git et un accès au dépôt. Pour lancer les applications, utilisez Docker avec BuildKit et Compose v2. Si vous avez déjà une copie, partez de la racine de Contexture.

```sh
git clone https://github.com/solo812/Contexture.git
cd Contexture
```

Sans Docker, utilisez Node.js 22.14 ou plus récent pour vérifier les deux manuels. Les tests doivent réussir et les deux produits apparaître sans changement. Cette commande ne lance pas le portail.

```sh
(cd examples/monorepo && node --test apps/*/Features/*/tests/*.test.mjs && node scripts/prepare.mjs)
```

## 2. Lancer Fieldwork

À la racine de Contexture, lancez l’exemple avec Docker Compose v2 et vérifiez les deux produits.

```sh
cd examples/monorepo
docker compose up --build --wait
docker compose exec -T contexture node /verify.mjs
```

## 3. Suivre une décision

1. [Dispatch](http://127.0.0.1:24880/dispatch) — Cliquez sur **Save visit**, puis appuyez sur **Alt + Shift + C** en gardant le focus sur le bouton. La visite est enregistrée sans confirmation, faute de contact sur site.
2. [Billing](http://127.0.0.1:24880/billing) — Cliquez sur **Record payment** avec les mêmes données. Le reçu est mis en file d’attente, car le contact de facturation est vérifié.

![Suivre une décision](../../assets/screenshots/fieldwork-dispatch.png)

[Product explorer](http://127.0.0.1:24881/) — Choisissez Dispatch ou Billing.

Arrêtez l’exemple depuis le même dossier. Les volumes conservent les modifications.

```sh
docker compose down
cd ../..
```

## 4. Choisir un assistant de programmation

L’exemple fonctionne sans assistant. Pour votre application, installez l’outil en ligne de commande de Codex ou de Claude Code et connectez-vous. Utilisez `$contexture:setup` dans Codex ou `/contexture:contexture` dans Claude Code. Pour les deux clients, installez les deux outils et retirez `--codex-only`.

## 5. Connecter son application

Prévoyez Node.js 22.14+, npm, Python 3, Rust 1.92+, Cargo et un éditeur de liens. Depuis la racine de Contexture, remplacez le chemin par la racine d’un autre dépôt Git de confiance avec au moins un commit.

```sh
CTX="$PWD"
APP="/absolute/path/to/your-app"
export CONTEXTURE_HOST_ROOT="$APP"
git -C "$APP" rev-parse --show-toplevel
```

Vérifiez la racine et adaptez les identifiants et les dossiers `src` et `tests`. La commande écrit dans `contexture/`. Les personnes ayant accès au dépôt peuvent lire les fiches ajoutées à Git.

```sh
node "$CTX/plugins/contexture/skills/contexture-maintain/scripts/apply.mjs" \
  --root "$APP" --repo my-suite --product bookings --include src --include tests
"$CTX/contexture.rebuild.sh" --dry-run
```

Vérifiez le plan et choisissez le mode natif ou Docker. Gardez l’état privé hors de Git. Vérifiez le produit avant d’envoyer la question à l’assistant.

```sh
"$CTX/contexture.rebuild.sh" --setup --codex-only
cd "$APP"
export CONTEXTURE_PRODUCT=bookings
"$HOME/.config/contexture/bin/contexture" status --root "$APP"
```

**Codex / Claude Code**

```text
Avec Contexture, suis l’enregistrement d’une réservation. Cite la règle, le code et le test du cas d’échec. Indique les points à vérifier sans modifier les fichiers.
```

## Obtenir de l’aide

En cas d’échec, lancez `docker compose ps -a` dans `examples/monorepo`. Si les ports sont occupés, modifiez `FIELDWORK_APP_PORT` et `FIELDWORK_PORT` avant le démarrage.

Posez vos questions dans Discussions et signalez les anomalies reproductibles dans Issues. La [page Discord](../community.md#discord) contient l’invitation et les liens vers les salons.

[Guides et ressources](../README.md) · [Fieldwork](../../examples/monorepo/README.md) · [GitHub Discussions](https://github.com/solo812/Contexture/discussions)
