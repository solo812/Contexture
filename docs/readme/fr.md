<p align="center"><img src="../../plugins/contexture/skills/setup/inspector/contexture-inspect.svg" width="60" height="60" alt=""></p>
<h1 align="center">Contexture</h1>
<p align="center"><strong>Un contexte partagé entre équipes et agents IA</strong></p>
<p align="center">
  <a href="https://discord.gg/JH9fq9tNr"><img alt="Rejoindre Discord" src="https://img.shields.io/badge/Discord-5865F2?style=for-the-badge&amp;logo=discord&amp;logoColor=white" height="36"></a>
</p>

<p align="center">
  <sub><a href="../../README.md">English</a> · <a href="es.md">Español</a> · <a href="pt-BR.md">Português (Brasil)</a> · <strong>Français</strong> · <a href="de.md">Deutsch</a> · <a href="ja.md">日本語</a> · <a href="zh-CN.md">简体中文</a></sub>
</p>

Pour répondre à une seule demande du support, il faut parfois retrouver une décision dans un ancien ticket, lire le code et demander ce qui a été testé. Contexture relie les règles de chaque fonctionnalité aux écrans, au code et aux tests dans un manuel consultable dans le dépôt Git de votre application.

## Contoso Real Estate avec Contexture

Dans cette application fictive, sélectionnez « Schedule a showing » pour consulter les règles de visite.

<p align="center">
  <a href="../../assets/screenshots/contoso-inspector.png"><img src="../../assets/screenshots/contoso-inspector.png" width="720" alt="Illustration des repères Contexture sur la navigation, la recherche, la liste et chaque annonce. Le panneau explique la règle des 24 heures."></a>
</p>

La règle autorise un préavis de 24 heures pile, mais le calendrier exclut ce créneau.

### Contexture · Contoso Real Estate

<p align="center">
  <a href="../../assets/screenshots/contoso-operations.png"><img src="../../assets/screenshots/contoso-operations.png" width="350" alt="Contoso Real Estate · Opérations métier"></a>
  <a href="../../assets/screenshots/contoso-business-rules.png"><img src="../../assets/screenshots/contoso-business-rules.png" width="350" alt="Contoso Real Estate · Règles métier"></a><br>
  <sub>Opérations métier &nbsp; · &nbsp; Règles métier</sub>
</p>

<p align="center">
  <a href="../../assets/screenshots/contoso-screens.png"><img src="../../assets/screenshots/contoso-screens.png" width="350" alt="Contoso Real Estate · Écrans et composants"></a>
  <a href="../../assets/screenshots/contoso-features.png"><img src="../../assets/screenshots/contoso-features.png" width="350" alt="Contoso Real Estate · Explorateur de fonctionnalités"></a><br>
  <sub>Écrans et composants &nbsp; · &nbsp; Explorateur de fonctionnalités</sub>
</p>

<p align="center">
  <a href="../../assets/screenshots/contoso-tasks.png"><img src="../../assets/screenshots/contoso-tasks.png" width="460" alt="Contoso Real Estate · Tâches des agents"></a><br>
  <sub>Tâches des agents</sub>
</p>

## [Premiers pas avec Contexture](../get-started/fr.md)

Fieldwork utilise des données fictives. Aucun assistant ni aucune clé d’API ne sont nécessaires. L’exemple n’envoie pas de courriel et ne traite aucun paiement.

[Fieldwork](../../examples/monorepo/README.md#run-the-whole-example)

## Choisir un assistant de programmation

L’exemple fonctionne sans assistant. Pour votre application, installez l’outil en ligne de commande de Codex ou de Claude Code et connectez-vous. Utilisez `$contexture:setup` dans Codex ou `/contexture:contexture` dans Claude Code. Pour les deux clients, installez les deux outils et retirez `--codex-only`.

```text
Avec Contexture, suis l’enregistrement d’une réservation. Cite la règle, le code et le test du cas d’échec. Indique les points à vérifier sans modifier les fichiers.
```

Pour connecter votre application, suivez le [guide d’installation](../get-started/fr.md). Toute personne ayant accès au dépôt peut lire les fiches et les extraits de code ajoutés à Git.

## Guides et ressources

[Premiers pas avec Contexture](../get-started/fr.md) · [Fieldwork](../../examples/monorepo/README.md) · [CLI / MCP](../../contexture-developer-guide.md#cli-mcp-and-http-reference) · [GitHub Releases](https://github.com/solo812/Contexture/releases) · [AGPL-3.0-only](../../LICENSE)

Posez vos questions dans Discussions et signalez les anomalies reproductibles dans Issues. La [page Discord](../community.md#discord) contient l’invitation et les liens vers les salons.

[GitHub Discussions](https://github.com/solo812/Contexture/discussions) · [Issues](https://github.com/solo812/Contexture/issues/new/choose) · [CONTRIBUTING](../../CONTRIBUTING.md) · [SECURITY](../../SECURITY.md)
