<p align="center">
  <img src="../../plugins/contexture/skills/setup/inspector/contexture-inspect.svg" width="64" height="64" alt="">
</p>
<h1 align="center">Contexture</h1>
<p align="center"><strong>Un meilleur moyen de partager le contexte entre humains et IA</strong></p>
<p align="center">
  Remplacez les fichiers de contexte éparpillés par un guide produit vivant dans Git.<br>
  Les humains le lisent dans l’application, les agents de programmation via MCP, et les règles qui comptent sont protégées contre les changements accidentels.<br>
  Règles métier, fonctionnalités, écrans, code et tests, reliés entre eux.
</p>
<p align="center">
  <a href="#démarrer-en-trois-étapes"><img alt="Installer Contexture" src="https://img.shields.io/badge/Installer%20Contexture-285DCD?style=for-the-badge" height="30"></a>
  <a href="https://contexture.tools/fr/get-started/"><img alt="Documentation" src="https://img.shields.io/badge/Documentation-285DCD?style=for-the-badge" height="30"></a>
  <a href="https://discord.gg/JH9fq9tNr"><img alt="Rejoindre Discord" src="https://img.shields.io/badge/Rejoindre%20Discord-5865F2?style=for-the-badge&amp;logo=discord&amp;logoColor=white" height="30"></a>
  <a href="#contribuer"><img alt="PR bienvenues" src="https://img.shields.io/badge/PR-bienvenues-122D70?style=for-the-badge" height="30"></a>
</p>

<p align="center">
  <sub><a href="../../README.md">English</a> · <a href="es.md">Español</a> · <a href="pt-BR.md">Português (Brasil)</a> · <strong>Français</strong> · <a href="de.md">Deutsch</a> · <a href="ja.md">日本語</a> · <a href="zh-CN.md">简体中文</a></sub>
</p>

<p align="center">
  <a href="../../assets/diagrams/before-after.svg"><img src="../../assets/diagrams/before-after.svg" width="820" alt="Avant : les règles sont éparpillées dans sept fichiers Markdown, les agents de programmation agissent selon ce qu’ils lisent, et un changement de règle involontaire se perd dans une pull request de 15 204 lignes. Après, avec Contexture : une règle verrouillée oblige l’agent à demander l’autorisation et une personne approuve ou refuse, tandis qu’un changement sur une règle non verrouillée se poursuit et s’affiche pour information."></a>
</p>

## Le problème

À mesure que les équipes confient davantage de travail aux agents IA, **la qualité de ce qui est livré dépend du contexte**. Avant de modifier le logiciel, une personne ou un agent doit connaître les règles métier, les fonctionnalités, les parcours d’interface et les changements récents.

Aujourd’hui, ce contexte vit dans **des dizaines de fichiers Markdown et HTML** éparpillés dans le dépôt, plus un ou deux tableurs et ce que quelqu’un a en tête. Censé aider, il finit par devenir un handicap :

- **Personne ne peut le lire.** Trouver un passage et vérifier qu’il est encore vrai prend plus de temps que de faire le changement. Les longs fichiers sont survolés, et les exceptions passent à la trappe.
- **On l’oublie.** Humains et agents cessent de mettre les fichiers à jour. Les copies d’une même règle divergent, et la documentation manquante reste invisible.
- **Un contexte obsolète fait des dégâts.** L’agent suivant prend un fichier périmé pour la vérité et construit avec assurance le mauvais comportement.
- **Les agents en chargent trop ou trop peu.** Ils lisent des fichiers entiers, gaspillent des tokens sur des détails sans rapport, et une nouvelle session rate l’exception qu’un collègue a manquée la veille.
- **Rien n’est relié.** Une règle ne renvoie ni à l’écran qu’elle régit, ni au code qui l’applique, ni au test qui la prouve. Personne ne peut dire avec certitude ce que fait un bouton.
- **Rien n’est protégé.** Une règle critique n’est qu’un paragraphe de plus dans un fichier. Un agent peut changer le comportement qui en dépend, et le relecteur n’a aucun moyen simple de s’en rendre compte.

## Ce que propose Contexture

Contexture génère et maintient **un guide produit unique et partagé dans Git**, composé de fiches structurées et reliées plutôt que de prose en vrac. Les product owners rédigent les règles en langage courant. Les développeurs les relient au code et aux tests. Les agents IA récupèrent exactement les fiches dont une tâche a besoin, à chaque session.

<p align="center">
  <a href="../../assets/diagrams/one-guide.svg"><img src="../../assets/diagrams/one-guide.svg" width="820" alt="Des fichiers de contexte éparpillés, obsolètes et dupliqués sont remplacés par un seul guide produit Contexture dans Git. Il relie les opérations métier, les fonctionnalités et les règles métier aux écrans, au code, aux tests et aux lacunes. L’application, le portail et l’agent de programmation lisent la même fiche."></a>
</p>

Ensemble, ces atouts offrent à votre équipe une façon plus claire de comprendre le produit aujourd’hui, et de garder cette compréhension à mesure qu’il évolue :

| | Ce que vous obtenez | Comment |
|---|---|---|
| **Organisé** | Un seul endroit pour ce que fait le produit et pourquoi | Des fiches typées et reliées, avec des identifiants stables, suivent la chaîne **opération métier → fonctionnalité → règle métier**. Écrans, calculs, chemins de code, tests, intégrations, lacunes et tâches à faire se rattachent à cette colonne vertébrale. |
| **Lisible** | Chacun trouve la réponse sans lire le code | Survolez une page, un onglet, une carte ou un bouton dans l’application pour voir les règles qui se cachent derrière. Parcourez et recherchez tout le guide dans le portail. |
| **À jour** | Le guide suit le rythme du code | Les fiches sont versionnées avec le code qu’elles décrivent. Une actualisation facultative s’exécute après chaque commit, les agents mettent à jour les fiches touchées par leur diff, et les désaccords sont confiés à une personne. |
| **Prêt pour les agents** | Les agents partent des bons faits | Un serveur MCP en lecture seule renvoie une synthèse courte : règles pertinentes, exceptions, lacunes, chemins de code et prochain test à lancer. |
| **Protégé** | Les règles critiques ne changent pas par accident | Verrouillez une règle : toute modification d’un agent sur cette règle ou sur le code qui l’applique s’arrête pour revue. Seule une personne peut approuver. |
| **Vérifiable** | Le travail de l’IA se relit plus vite | Un changement proposé indique ce qui change, pourquoi et qui est concerné. La formulation exacte, les fichiers et les preuves de test sont à un clic. |

### Une fiche à trois endroits

| Où | Pour qui | Ce qui se passe |
|---|---|---|
| 🔍 **Dans votre application** | Tout le monde | Activez les repères de contexte, survolez une page, un onglet, une carte ou un bouton, et lisez les règles, fonctionnalités et tests qui se cachent derrière. Sans fouiller dans les fichiers. |
| 🗂️ **Dans le portail** | Product owners, support, QA, parties prenantes | Parcourez, recherchez et modifiez tout le guide produit comme une documentation, puis suivez les liens des opérations aux règles, jusqu’au code partagé et aux tests. |
| 🤖 **Dans votre agent de programmation** | Codex, Claude Code, Gemini CLI | Un serveur MCP intégré, en lecture seule, renvoie une synthèse courte : règles pertinentes, exceptions, lacunes, chemins de code et prochain test à lancer. |

**Une fiche, une identité, trois lecteurs.** Un product owner, un développeur et un agent qui partent du même écran aboutissent à la même règle et à la même lacune connue. Chacun peut désormais désigner la même action et en parler avec les mêmes mots.

### Pourquoi c’est mieux qu’un dossier de fichiers de contexte

| | Markdown et HTML éparpillés | Contexture |
|---|---|---|
| **Structure** | Prose libre, un style par auteur | Fiches typées et reliées, avec des identifiants stables |
| **Trouver une réponse** | Grep, survol et espoir | Recherche par question en langage courant, identifiant de règle, adresse de page ou chemin de fichier |
| **Lisible par les humains** | Seulement si l’on sait où chercher | Un portail, plus des repères directement sur l’écran que vous connaissez déjà |
| **Contexte des agents** | Fichiers entiers, tokens gaspillés | Une synthèse ciblée, avec toutes les preuves sur demande |
| **Décidé, implémenté, testé** | Mélangés dans un même paragraphe | Trois faits distincts : une règle approuvée peut toujours afficher un test en échec |
| **Connaissance manquante** | Invisible | Signalée clairement comme « pas encore documentée », jamais comblée par des suppositions |
| **Rester à jour** | Dérive en silence | Actualisation facultative après chaque commit ; les divergences arrivent dans une boîte de revue |
| **Informations obsolètes** | L’agent suivant les prend pour la vérité | Les preuves sont revérifiées quand leur source change, et une personne tranche l’écart |
| **Règles critiques** | Un paragraphe de plus que n’importe qui peut écraser | Verrouillables, avec une approbation humaine signée avant qu’un agent ne les modifie |
| **Relire le travail de l’IA** | Lire le diff et deviner l’intention | La proposition indique ce qui change, pourquoi et qui est concerné |

## Comment ça marche

1. **Installez** avec une seule commande dans le dépôt de votre application. Contexture exécute le portail et l’API en local dans Docker et enregistre le plugin auprès de votre agent de programmation.
2. **Documentez.** Demandez à votre agent de documenter une action, un écran ou tout un domaine. Il remonte de l’interface jusqu’au backend, trouve les tests et propose des fiches. Vous les relisez avant que quoi que ce soit ne soit écrit.
3. **Commitez.** Les fiches sont des fichiers JSON dans `contexture/` au sein de votre dépôt : la connaissance est relue, versionnée et branchée avec le code qu’elle décrit. Aucun secret ni aucune donnée client n’y entre.
4. **Utilisez-le partout.** Activez les repères dans votre build de développement, parcourez le portail et laissez chaque session d’agent récupérer une synthèse ciblée via MCP.
5. **Faites-le vivre.** Quand le produit évolue, les agents ne mettent à jour que les fiches touchées par leur diff. Les divergences entre l’application et le guide partent en revue, et c’est une personne qui tranche. **Un agent ne peut pas approuver une règle protégée. Chaque décision est signée avec un code secret que seule une personne connaît.**

Contexture est **local-first** et fonctionne avec **n’importe quelle stack** : l’inspecteur est du JavaScript simple sur du HTML, ne se charge que dans les builds de développement et n’est jamais livré en production. Votre application fonctionne exactement de la même façon quand Contexture est arrêté.

## Démarrer en trois étapes

Contexture s’installe dans **le dépôt Git de votre application**. Inutile de cloner ce dépôt.

**Prérequis :** Node.js 22.14+, Docker (Compose v2), Git et, en option, Codex, Claude Code ou Gemini CLI connecté pour la prise en charge des agents.

**1. Installez.** Depuis la racine de votre application, avec Docker en cours d’exécution :

```bash
npx @solo812/contexture install
```

Appuyez sur Entrée pour utiliser le nom de votre dossier comme nom d’application. Quand **ready at http://127.0.0.1:4780** s’affiche, ouvrez cette adresse.

**2. Vérifiez.**

```bash
npx @solo812/contexture doctor
```

**3. Documentez votre première fonctionnalité.** Rouvrez votre agent de programmation dans le dépôt de l’application et demandez :

```text
Avec Contexture, documente l’action Save booking. Remonte du bouton jusqu’au
backend et trouve les tests qui la couvrent. Montre-moi les changements
proposés avant d’écrire quoi que ce soit.
```

Relisez les fiches, commitez `contexture/`, et vos collègues obtiennent le même guide avec la même commande.

[Guide d’installation complet](../get-started/fr.md) · [Installer sans npm](../manual-install.md) · [Démarrer, arrêter et mettre à jour](../operations.md) · [Essayer la démo Fieldwork](../../examples/monorepo/README.md#run-the-whole-example) · [Guide du développeur](../../contexture-developer-guide.md)

## Voir ce que fait une action

Dans cet exemple fictif, un acheteur veut visiter une maison demain à 10 h. Il est 10 h aujourd’hui. **Pourquoi l’agent ne peut-il pas réserver ce créneau ?**

Utilisez l’interrupteur pour **activer ou désactiver les repères de contexte**. Survolez les annonces pour voir les règles de tout le groupe, ou inspectez **Schedule a showing** sur une seule carte. L’inspecteur nomme la règle **Minimum notice**, montre que le produit et la règle divergent, et renvoie au code et aux tests.

<p align="center">
  <a href="../../assets/screenshots/oceanside-real-estate-inspector.png"><img src="../../assets/screenshots/oceanside-real-estate-inspector.png" width="720" alt="Illustration des repères Contexture sur la navigation, la recherche, le groupe d’annonces et chacune des trois maisons. L’inspecteur explique la règle du préavis de 24 heures."></a>
</p>

<p align="center"><sub>Cette illustration montre tous les points d’inspection à la fois. Dans l’application, survolez un élément pour faire apparaître son icône. Sélectionnez l’image pour l’agrandir.</sub></p>

### Que vérifie le serveur ?

Le calendrier peut masquer un créneau valide avant même que le serveur reçoive la demande. La règle **Minimum notice** relie ce créneau au code de réservation et aux tests.

<p align="center">
  <a href="https://contexture.tools/showcases/#a-showing-exactly-24-hours-away"><img src="../../assets/screenshots/oceanside-real-estate-backend.png" width="720" alt="L’API refuse un préavis de 23 heures avec le code HTTP 422 et accepte exactement 24 heures avec le code HTTP 200."></a>
</p>

L’API refuse un préavis de 23 heures avec le code HTTP 422 et accepte exactement 24 heures avec le code HTTP 200.

[Essayer les trois créneaux](https://contexture.tools/showcases/#a-showing-exactly-24-hours-away) · Voir le code [Node](../../examples/real-estate/apps/node/api/tours.mjs) / [Python](../../examples/real-estate/apps/python/tours.py) · [Test de la valeur limite](../../tests/consumer-journey.test.mjs)

## Protéger les règles qui comptent

La plupart des règles doivent rester faciles à modifier. Quelques-unes ne doivent jamais changer par accident : **verrouillez**-les. Dès lors, toute modification d’un agent sur la règle ou sur les fichiers qui l’appliquent est bloquée, et l’agent propose le changement à la place. Une personne lit la proposition en langage métier, puis l’approuve ou la refuse.

Une règle non verrouillée continue d’avancer. L’agent la modifie au besoin, la nouvelle formulation est enregistrée comme une révision de la règle, et vous la vérifiez plus tard dans **Review changes**, avec la formulation actuelle et la formulation proposée côte à côte.

<p align="center">
  <a href="../../assets/diagrams/rule-protection.svg"><img src="../../assets/diagrams/rule-protection.svg" width="820" alt="Un agent tente de modifier une règle verrouillée ou un fichier qui l’applique. La modification est bloquée et l’agent reçoit un lien vers la revue de la règle. L’agent propose ce qui change, pourquoi et qui est concerné. Une personne approuve ou refuse et signe avec un code secret personnel. Le travail approuvé peut continuer pendant 24 heures au plus, et la CI peut auditer le résultat. Si la règle n’est pas verrouillée, la modification se poursuit, la nouvelle formulation est enregistrée avec son motif, et le responsable compare ensuite la formulation actuelle et la formulation proposée dans Review changes."></a>
</p>

**Seules les règles verrouillées exigent une approbation.** Choisissez **Lock** pour protéger une règle contre les changements accidentels. **Unlock** lui permet d’évoluer. Aucune de ces actions n’exige de code secret.

Comparez les versions et examinez les conséquences avant d’approuver ou de refuser la modification. [Oceanside Realty](../../examples/real-estate/README.md)

<a href="../../assets/screenshots/oceanside-realty-map.png"><img alt="Carte du produit" src="../../assets/screenshots/oceanside-realty-map.png" width="350"></a>
<a href="../../assets/screenshots/oceanside-realty-rule.png"><img alt="Règle métier verrouillée" src="../../assets/screenshots/oceanside-realty-rule.png" width="350"></a>
<a href="../../assets/screenshots/oceanside-realty-review.png"><img alt="Examen de la règle" src="../../assets/screenshots/oceanside-realty-review.png" width="350"></a>

<a href="../../assets/screenshots/oceanside-realty-blade.png"><img alt="Inspecteur" src="../../assets/screenshots/oceanside-realty-blade.png" width="350"></a>
<a href="../../assets/screenshots/oceanside-realty-generated.png"><img alt="Tests" src="../../assets/screenshots/oceanside-realty-generated.png" width="350"></a>

## Dans le portail Contexture

L’inspecteur répond aux questions pendant que vous utilisez l’application. Dans le portail, vous rédigez les règles, voyez où elles s’appliquent et relisez les changements proposés. Sélectionnez une capture d’écran pour l’agrandir.

### Trouver la règle derrière un processus

Dans **Business Operations**, filtrez par domaine fonctionnel, rôle ou écran pour trouver **Book a visit**. Ouvrez **Minimum notice** dans **Business rules** pour voir la formulation approuvée et toutes les opérations qu’elle régit.

<p align="center">
  <a href="../../assets/screenshots/oceanside-real-estate-operations.png"><img src="../../assets/screenshots/oceanside-real-estate-operations.png" width="350" alt="Oceanside Real Estate · Opérations métier"></a>
  <a href="../../assets/screenshots/oceanside-real-estate-business-rules.png"><img src="../../assets/screenshots/oceanside-real-estate-business-rules.png" width="350" alt="Oceanside Real Estate · Règles métier"></a><br>
  <sub>Opérations métier &nbsp; · &nbsp; Règles métier</sub>
</p>

### Voir ce qu’un changement affecte d’autre

**Screens and placements** relie **My listings** au processus de réservation. **Feature explorer** montre que la planification et la replanification partagent les deux mêmes règles. Un changement du délai de préavis exige des tests pour les deux.

<p align="center">
  <a href="../../assets/screenshots/oceanside-real-estate-screens.png"><img src="../../assets/screenshots/oceanside-real-estate-screens.png" width="350" alt="Oceanside Real Estate · Écrans et composants"></a>
  <a href="../../assets/screenshots/oceanside-real-estate-features.png"><img src="../../assets/screenshots/oceanside-real-estate-features.png" width="350" alt="Oceanside Real Estate · Explorateur de fonctionnalités"></a><br>
  <sub>Écrans et composants &nbsp; · &nbsp; Explorateur de fonctionnalités</sub>
</p>

### Demander à un agent d’évaluer un changement

Dans **Agent tasks**, rédigez une question sur la réduction du délai de préavis et joignez la fiche **Minimum notice** pour inclure ses preuves. Avec un fournisseur configuré, lancez la tâche une fois ou à chaque modification de la fiche, puis examinez le résultat.

<p align="center">
  <a href="../../assets/screenshots/oceanside-real-estate-tasks.png"><img src="../../assets/screenshots/oceanside-real-estate-tasks.png" width="460" alt="Oceanside Real Estate · Tâches des agents"></a><br>
  <sub>Tâches des agents</sub>
</p>

### Votre agent, déjà briefé

Le plugin démarre un [serveur Model Context Protocol (MCP)](../../contexture-developer-guide.md#cli-mcp-and-http-reference) local en lecture seule. Demandez à votre agent de programmation :

> *Quelles fonctionnalités utilisent la règle de préavis minimum, et quels tests les couvrent ?*

Il trouve seul les fiches pertinentes, les extraits de code et les preuves de test, sans que vous ayez à chercher des fichiers ni à les coller dans un prompt. Les humains gèrent les fiches et relisent les changements dans le portail.

## Une documentation qui évolue d’elle-même

Imaginez que l’équipe fasse passer le préavis minimum de 24 heures à 12. Un product owner met à jour **Minimum notice** une seule fois. Quiconque ouvre **Schedule a showing** ou **Reschedule a showing** suit le lien vers la même décision. Un développeur vérifie les deux calendriers, et un agent de programmation s’appuie sur cette règle pour proposer des tests pour la nouvelle limite.

Avec l’actualisation automatique activée, chaque commit met à jour les liens entre règles, code et tests. Quand l’application et le guide divergent, quiconque inspecte la fonctionnalité peut signaler l’écart pour revue. L’équipe décide alors s’il faut changer le comportement ou la règle.

## Ce qui est inclus

### Pour les product owners, les parties prenantes et les équipes non techniques

Tout se rédige et se gère directement dans le produit. Aucun code requis.

| Fonctionnalité | Ce que vous y gagnez |
|---|---|
| **Domaines fonctionnels et fonctionnalités** | Regroupez les fonctionnalités liées et voyez où elles sont utilisées. |
| **Opérations métier** | Décrivez chaque processus, qui l’exécute, comment il démarre, se termine et échoue. |
| **Règles métier** | Rédigez une règle une seule fois sous un identifiant stable et reliez-la à chaque fonctionnalité qu’elle régit. |
| **Verrous et approbations de règles** | Verrouillez une règle critique, puis approuvez ou refusez chaque changement proposé avec une décision signée et un historique. |
| **Intégrations tierces** | Expliquez quelles données un service reçoit et ce qui se passe s’il tombe en panne. |
| **Écrans et calculs** | Sachez à quoi sert chaque page et chaque onglet, et comment chaque chiffre affiché est calculé. |
| **Repères de contexte dans l’application** | Activez les repères pour voir les règles derrière un écran, une section ou un bouton. |
| **Boîte de revue** | Comparez le comportement signalé à la règle convenue et approuvez la formulation exacte d’un changement. |
| **Lacunes, tâches et idées** | Gardez les questions ouvertes sous la fonctionnalité concernée, pas dans un outil de suivi séparé que personne ne lit. |

### Pour les développeurs et les agents de programmation

| Fonctionnalité | Ce que vous y gagnez |
|---|---|
| **Les règles approuvées comme point de départ** | Les agents partent des règles approuvées et des exceptions connues au lieu de deviner à partir du code. |
| **Serveur MCP intégré** | Les agents interrogent l’espace de travail actuel par question, identifiant de règle, adresse de page ou chemin de fichier. |
| **Contexte partagé entre agents** | Codex, Claude Code et Gemini CLI reçoivent les mêmes décisions, références de code et tests. |
| **Protection avant modification** | Quand un agent pris en charge tente d’écrire dans les fichiers d’une règle verrouillée, il est arrêté et reçoit un lien vers la revue. Un audit de release rattrape ce qu’un hook local laisse passer. |
| **Inspecteur de développement** | Remontez d’une page, d’une vue, d’un composant ou d’une zone à ses règles, à sa chaîne d’appels et à ses tests, tout en utilisant l’application. |
| **Documentation automatique** | Activez le [hook post-commit](../../contexture-developer-guide.md#plugin-and-skills-index) facultatif pour [actualiser la documentation de référence](../../contexture-developer-guide.md#what-every-refresh-generates) après chaque commit. |
| **Diagrammes d’architecture et de séquence** | Explorez la structure du système et générez des diagrammes à partir des étapes documentées et des appels tracés. |
| **Analyse d’impact** | Voyez toutes les fonctionnalités qui appellent une fonction partagée avant de la modifier. |
| **Couverture de tests** | Voyez quelles règles ont des tests et où une régression pourrait passer inaperçue. |
| **Tâches des agents** | Avec un fournisseur configuré, demandez une analyse à la volée ou à chaque modification d’une fiche. |

### Du développeur solo à la grande organisation

| Qui l’utilise | Ce qu’apporte le contexte partagé |
|---|---|
| **Développeur solo** | Reprenez là où vous vous étiez arrêté, même dans une toute nouvelle session d’IA. Vos décisions et vos tests restent avec le code. |
| **Petite équipe** | Offrez au produit, à l’ingénierie et au support un seul endroit pour vérifier le comportement attendu et trancher les signalements contradictoires. |
| **Grande organisation** | Séparez les règles de chaque produit, suivez le code partagé entre fonctionnalités et intégrez de nouvelles équipes grâce à des guides versionnés dans Git. |

## Contexture est développé avec Contexture

Le développement de Contexture s’appuie sur sa propre instance de Contexture. Le guide produit dans [`contexture/`](../../contexture/products/contexture/) contient les règles, les fonctionnalités, les tests et les décisions de ce code, et les agents de programmation les consultent avant toute modification. Une règle verrouillée bloque la modification du code qui l’applique jusqu’à l’approbation du responsable. Les décisions d’implémentation sont enregistrées pour que le responsable les examine ensuite.

## Contribuer

**Les PR sont les bienvenues !** Si vous avez déjà perdu un après-midi à cause d’un fichier de contexte obsolète, venez nous aider à construire mieux.

- 🐛 Un bug ? [Ouvrez une issue](https://github.com/solo812/Contexture/issues/new/choose) avec une reproduction minimale utilisant des données fictives.
- 💡 Une idée ? Lancez une discussion dans [Discussions](https://github.com/solo812/Contexture/discussions) ou venez dire bonjour sur [Discord](https://discord.gg/JH9fq9tNr).
- 🔧 Prêt à coder ? Lisez [CONTRIBUTING.md](../../CONTRIBUTING.md), choisissez une issue et ouvrez une pull request sur `main`. Documentation, traductions, exemples et nouvelles intégrations de stack sont d’excellentes premières contributions.

[Poser une question](https://github.com/solo812/Contexture/discussions) · [Signaler un problème de sécurité](../../SECURITY.md) · [Versions](https://github.com/solo812/Contexture/releases)

---

<p align="center"><sub>© 2026 solo812 · <a href="../../LICENSE">AGPL-3.0-only</a></sub></p>
<p align="center"><sub>Pour une licence commerciale, un partenariat ou toute autre demande professionnelle, écrivez à <a href="mailto:contexture812@gmail.com">contexture812@gmail.com</a>.</sub></p>
