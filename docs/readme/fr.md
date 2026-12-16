<p align="center"><img src="../../plugins/contexture/skills/setup/inspector/contexture-inspect.svg" width="60" height="60" alt=""></p>
<h1 align="center">Contexture</h1>
<p align="center"><strong>Est-ce un bug ou le comportement prévu ?</strong></p>
<p align="center">
  <a href="https://discord.gg/JH9fq9tNr"><img alt="Rejoindre Discord" src="https://img.shields.io/badge/Discord-5865F2?style=for-the-badge&amp;logo=discord&amp;logoColor=white" height="36"></a>
</p>

<p align="center">
  <sub><a href="../../README.md">English</a> · <a href="es.md">Español</a> · <a href="pt-BR.md">Português (Brasil)</a> · <strong>Français</strong> · <a href="de.md">Deutsch</a> · <a href="ja.md">日本語</a> · <a href="zh-CN.md">简体中文</a></sub>
</p>

Pour répondre à une seule demande du support, il faut parfois retrouver une décision dans un ancien ticket, lire le code et demander ce qui a été testé. Contexture relie les règles de chaque fonctionnalité aux écrans, au code et aux tests dans un manuel consultable dans le dépôt Git de votre application.

**Le support peut-il rembourser exactement 500 dollars ?** Dans cet exemple fictif, la règle le permet, mais le code exige la validation d’un responsable. Aucun test ne couvre le montant exact.

![L’explorateur montre la divergence sur le seuil de remboursement.](../../assets/screenshots/explorer-desktop.png)

**Et si le plafond passait à 750 dollars ?** Dans **View impact**, distinguez l’erreur actuelle à 500 dollars des cas qui changeraient avec la nouvelle règle. La simulation ne modifie pas l’application.

![Comparaison de la règle actuelle, du code et du plafond proposé.](../../assets/screenshots/explorer-impact.png)

## [Premiers pas avec Contexture](../get-started/fr.md)

Fieldwork utilise des données fictives. Aucun assistant ni aucune clé d’API ne sont nécessaires. L’exemple n’envoie pas de courriel et ne traite aucun paiement.

À la racine de Contexture, lancez l’exemple avec Docker Compose v2 et vérifiez les deux produits.

```sh
cd examples/monorepo
docker compose up --build --wait
docker compose exec -T contexture node /verify.mjs
```

[Dispatch](http://127.0.0.1:24880/dispatch) · [Billing](http://127.0.0.1:24880/billing)

Cliquez sur **Save visit**, puis appuyez sur **Alt + Shift + C** en gardant le focus sur le bouton. La visite est enregistrée sans confirmation, faute de contact sur site. Cliquez sur **Record payment** avec les mêmes données. Le reçu est mis en file d’attente, car le contact de facturation est vérifié.

![Suivre une décision](../../assets/screenshots/fieldwork-dispatch.png)

![Dans Billing, l’inspecteur explique pourquoi le reçu est mis en file d’attente pour le contact de facturation vérifié.](../../assets/screenshots/fieldwork-billing.png)

Arrêtez l’exemple depuis le même dossier. Les volumes conservent les modifications. `docker compose down`

## Quelles autres fonctionnalités risquent de changer ?

Dans cet autre exemple fictif, 52 fonctionnalités partagent le même code de notification. Planifier une visite peut déclencher une confirmation. L’annuler doit aussi arrêter les rappels déjà en attente.

![Fonctionnalités regroupées selon le comportement attendu des notifications.](../../assets/screenshots/explorer-callers.png)

## Que vérifie le test ?

Dans Dispatch, le test vérifie que la visite est enregistrée avec un avertissement. **Not run** indique qu’aucun résultat n’a encore été enregistré pour cette version.

![Le test montre les contacts, l’action et la vérification dans le code.](../../assets/screenshots/fieldwork-test.png)

Avec **Report & investigate**, vous pouvez transmettre le cas au responsable du produit. Il verra la décision actuelle et les points à vérifier.

![Signalement concernant la confirmation d’une visite, en attente de décision.](../../assets/screenshots/fieldwork-review.png)

## Choisir un assistant de programmation

L’exemple fonctionne sans assistant. Pour votre application, installez l’outil en ligne de commande de Codex ou de Claude Code et connectez-vous. Utilisez `$contexture:setup` dans Codex ou `/contexture:contexture` dans Claude Code. Pour les deux clients, installez les deux outils et retirez `--codex-only`.

```text
Avec Contexture, suis l’enregistrement d’une réservation. Cite la règle, le code et le test du cas d’échec. Indique les points à vérifier sans modifier les fichiers.
```

Pour connecter votre application, suivez le [guide d’installation](../get-started/fr.md). Toute personne ayant accès au dépôt peut lire les fiches et les extraits de code ajoutés à Git.

## Guides et ressources

[Premiers pas avec Contexture](../get-started/fr.md) · [Fieldwork](../../examples/monorepo/README.md) · [CLI / MCP](../../contexture-developer-guide.md#cli-mcp-and-http-reference) · [GitHub Releases](https://github.com/solo812/Contexture/releases) · [Contexture Internal Use License](../../LICENSE)

Posez vos questions dans Discussions et signalez les anomalies reproductibles dans Issues. La [page Discord](../community.md#discord) contient l’invitation et les liens vers les salons.

[GitHub Discussions](https://github.com/solo812/Contexture/discussions) · [Issues](https://github.com/solo812/Contexture/issues/new/choose) · [CONTRIBUTING](../../CONTRIBUTING.md) · [SECURITY](../../SECURITY.md)
