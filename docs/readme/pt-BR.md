<p align="center">
  <img src="../../plugins/contexture/skills/setup/inspector/contexture-inspect.svg" width="64" height="64" alt="">
</p>
<h1 align="center">Contexture</h1>
<p align="center"><strong>Um jeito melhor de pessoas e IA compartilharem contexto</strong></p>
<p align="center">
  Um guia de produto vivo, versionado no Git, que sua equipe lê no aplicativo e seus agentes de programação leem via MCP.<br>
  Regras de negócio, funcionalidades, telas, código e testes, conectados entre si e sempre a um clique de distância.
</p>
<p align="center">
  <a href="#comece-em-três-passos"><img alt="Instalar o Contexture" src="https://img.shields.io/badge/Instalar%20o%20Contexture-285DCD?style=for-the-badge" height="30"></a>
  <a href="https://contexture.tools/pt-BR/get-started/"><img alt="Documentação" src="https://img.shields.io/badge/Documenta%C3%A7%C3%A3o-285DCD?style=for-the-badge" height="30"></a>
  <a href="https://discord.gg/JH9fq9tNr"><img alt="Entrar no Discord" src="https://img.shields.io/badge/Entrar%20no%20Discord-5865F2?style=for-the-badge&amp;logo=discord&amp;logoColor=white" height="30"></a>
  <a href="#contribua"><img alt="PRs bem-vindos" src="https://img.shields.io/badge/PRs-bem--vindos-122D70?style=for-the-badge" height="30"></a>
</p>

<p align="center">
  <sub><a href="../../README.md">English</a> · <a href="es.md">Español</a> · <strong>Português (Brasil)</strong> · <a href="fr.md">Français</a> · <a href="de.md">Deutsch</a> · <a href="ja.md">日本語</a> · <a href="zh-CN.md">简体中文</a></sub>
</p>

## O problema

À medida que as equipes passam mais trabalho para agentes de IA, **a qualidade do que é entregue depende do contexto**. Regras de negócio, funcionalidades, fluxos de tela e mudanças recentes precisam ser compreendidos antes que qualquer pessoa ou agente altere o software de forma correta, completa e com provas de que tudo continua funcionando.

Hoje esse contexto costuma ficar em **dezenas de arquivos Markdown e HTML** espalhados pelo repositório, além de uma ou duas planilhas e do que está na cabeça de alguém. Esses arquivos foram escritos para agentes, mas ninguém consegue usá-los de verdade:

- **As pessoas não conseguem navegar neles.** Buscar, filtrar e conferir se um trecho ainda vale leva mais tempo do que fazer a mudança. Arquivos longos são lidos por cima (TL;DR), e as exceções passam despercebidas.
- **Os agentes carregam demais ou de menos.** Leem arquivos inteiros, gastam tokens com detalhes irrelevantes, e uma sessão nova deixa passar a mesma exceção que um colega ignorou ontem.
- **Nada se conecta.** Uma regra em um arquivo não aponta para a tela que ela governa, para o código que a aplica nem para o teste que a comprova. Quando o aplicativo e a documentação divergem, ninguém percebe.
- **Tudo se desatualiza.** Cópias da mesma regra divergem, e a documentação que falta é invisível.

## O que o Contexture oferece

O Contexture gera e mantém **um único guia de produto compartilhado no Git**, feito de registros estruturados e conectados em vez de texto solto. Product owners escrevem regras em linguagem simples. Desenvolvedores as conectam ao código e aos testes. Agentes de IA buscam exatamente os registros de que cada tarefa precisa, em todas as sessões.

Ele organiza o conhecimento do jeito que as pessoas pensam em um produto: **operação de negócio → funcionalidade → regra de negócio**, com telas, controles, cálculos, caminhos no código, testes, integrações, lacunas e pendências ligados a essa espinha dorsal. Depois, entrega o mesmo registro em três lugares:

| Onde | Para quem | O que acontece |
|---|---|---|
| 🔍 **No seu aplicativo em execução** | Todos | Ative as dicas de contexto, passe o mouse sobre qualquer página, aba, card ou botão e leia as regras, funcionalidades e testes por trás dele. Sem vasculhar arquivos. |
| 🗂️ **No portal** | Product owners, suporte, QA, stakeholders | Navegue, pesquise e edite todo o guia de produto como documentação e siga os links das operações às regras, ao código compartilhado e aos testes. |
| 🤖 **No seu agente de programação** | Codex, Claude Code, Gemini CLI | Um servidor MCP integrado e somente leitura devolve um resumo curto: as regras relevantes, exceções, lacunas, caminhos no código e o próximo teste a executar. |

**Um registro, uma identidade, três leitores.** Um product owner, um desenvolvedor e um agente que partem da mesma tela chegam à mesma regra e à mesma lacuna conhecida. Agora todos podem apontar para a mesma ação e usar as mesmas palavras para discuti-la.

### Por que é melhor que uma pasta de arquivos de contexto

| | Markdown e HTML espalhados | Contexture |
|---|---|---|
| **Estrutura** | Texto livre, com um estilo diferente por autor | Registros tipados e conectados, com IDs estáveis |
| **Encontrar uma resposta** | Grep, leitura por cima e torcida | Busca por pergunta em linguagem natural, ID da regra, endereço da página ou caminho do arquivo |
| **Legível para pessoas** | Só se você souber onde procurar | Um portal, mais dicas direto na tela que você já conhece |
| **Contexto para agentes** | Arquivos inteiros, tokens desperdiçados | Um resumo focado, com evidências completas sob demanda |
| **Decidido vs. implementado vs. testado** | Tudo misturado em um parágrafo | Três fatos separados, para que uma regra aprovada ainda possa mostrar um teste falhando |
| **Conhecimento que falta** | Invisível | Mostrado claramente como "ainda não documentado", nunca preenchido com suposições |
| **Manter atualizado** | Desatualiza em silêncio | Atualização opcional após cada commit; divergências vão para uma caixa de revisão |

### Para product owners, stakeholders e equipes não técnicas

Tudo isso é criado e gerenciado direto no produto. Sem precisar de código.

| | Funcionalidade | O que você ganha |
|:---:|---|---|
| ✅ | **Áreas funcionais e funcionalidades** | Agrupe funcionalidades relacionadas e veja onde as pessoas as usam. |
| ✅ | **Operações de negócio** | Descreva cada fluxo de trabalho: quem o executa, como começa, termina e falha. |
| ✅ | **Regras de negócio** | Escreva uma regra uma única vez com um ID estável e conecte-a a cada funcionalidade que ela governa. |
| ✅ | **Integrações com terceiros** | Explique quais dados um serviço recebe e o que acontece se ele falhar. |
| ✅ | **Telas e cálculos** | Saiba para que serve cada página e aba e como cada número exibido é calculado. |
| ✅ | **Dicas de contexto no aplicativo** | Ative as dicas para ver as regras por trás de uma tela, seção ou botão. |
| ✅ | **Caixa de revisão** | Compare o comportamento relatado com a regra acordada e aprove o texto exato de uma mudança. |
| ✅ | **Lacunas, pendências e ideias** | Mantenha as dúvidas em aberto na funcionalidade a que pertencem, não em um tracker separado que ninguém lê. |

### Para desenvolvedores e agentes de programação

| | Funcionalidade | O que você ganha |
|:---:|---|---|
| ✅ | **Resultados mais determinísticos** | Os agentes partem de regras aprovadas e exceções conhecidas em vez de adivinhar a partir do código. |
| ✅ | **Servidor MCP integrado** | Os agentes pesquisam o workspace atual por pergunta, ID da regra, endereço da página ou caminho do arquivo. |
| ✅ | **Contexto compartilhado entre agentes** | Codex, Claude Code e Gemini CLI recebem as mesmas decisões, referências ao código-fonte e testes. |
| ✅ | **Inspetor de desenvolvimento** | Rastreie uma página, view, componente ou região até suas regras, sua cadeia de chamadas e seus testes enquanto usa o aplicativo. |
| ✅ | **Documentação automática** | Ative o [hook de post-commit](../../contexture-developer-guide.md#plugin-and-skills-index) opcional para [atualizar a documentação de referência](../../contexture-developer-guide.md#what-every-refresh-generates) após cada commit. |
| ✅ | **Diagramas de arquitetura e de sequência** | Explore a estrutura do sistema e gere diagramas a partir de etapas documentadas e chamadas rastreadas. |
| ✅ | **Impacto de mudanças** | Veja todas as funcionalidades que chamam uma função compartilhada antes de editá-la. |
| ✅ | **Cobertura de testes** | Veja quais regras têm testes e onde uma regressão poderia passar despercebida. |
| ✅ | **Tarefas para agentes** | Com um provedor configurado, solicite análises sob demanda ou quando um registro mudar. |

## Como funciona

1. **Instale** com um único comando no repositório do seu aplicativo. O Contexture executa o portal e a API localmente no Docker e registra o plugin no seu agente de programação.
2. **Documente.** Peça ao seu agente para documentar uma ação, uma tela ou uma área inteira. Ele rastreia a interface até o backend, encontra os testes e propõe registros. Você os revisa antes que qualquer coisa seja gravada.
3. **Faça commit.** Os registros são arquivos JSON em `contexture/` no seu repositório, então o conhecimento é revisado, versionado e ramificado junto com o código que ele descreve. Nenhum segredo nem dado de cliente entra ali.
4. **Use em todo lugar.** Ative as dicas no seu build de desenvolvimento, navegue pelo portal e deixe cada sessão de agente buscar um resumo focado via MCP.
5. **Mantenha vivo.** Conforme o produto muda, os agentes atualizam apenas os registros afetados pelo diff. Divergências entre o aplicativo e o guia vão para revisão, e uma pessoa decide. **Agentes nunca podem aprovar uma regra de negócio.**

O Contexture é **local-first** e funciona com **qualquer stack**: o inspetor é JavaScript puro sobre HTML, carrega apenas em builds de desenvolvimento e nunca vai para produção. Seu aplicativo funciona exatamente igual com o Contexture parado.

## Regras protegidas no Oceanside Realty

O agente para antes de editar um arquivo protegido. Compare as versões e confira os efeitos antes de aprovar ou recusar a alteração. [Oceanside Realty · Docker Compose](../../examples/real-estate/README.md)

<a href="../../assets/screenshots/oceanside-realty-map.png"><img alt="Mapa do produto" src="../../assets/screenshots/oceanside-realty-map.png" width="350"></a>
<a href="../../assets/screenshots/oceanside-realty-rule.png"><img alt="Regra de negócio bloqueada" src="../../assets/screenshots/oceanside-realty-rule.png" width="350"></a>
<a href="../../assets/screenshots/oceanside-realty-review.png"><img alt="Revisão da regra" src="../../assets/screenshots/oceanside-realty-review.png" width="350"></a>

<a href="../../assets/screenshots/oceanside-realty-blade.png"><img alt="Inspetor" src="../../assets/screenshots/oceanside-realty-blade.png" width="350"></a>
<a href="../../assets/screenshots/oceanside-realty-generated.png"><img alt="Testes" src="../../assets/screenshots/oceanside-realty-generated.png" width="350"></a>

## Aplicativo de exemplo Oceanside Real Estate com o Contexture

Neste exemplo fictício, um comprador quer visitar um imóvel amanhã às 10h. Agora são 10h de hoje. **Por que o agente não consegue agendar esse horário?**

Use o botão para **ativar ou desativar as dicas de contexto**. Passe o mouse sobre a lista de imóveis para ver as regras do grupo inteiro, ou inspecione **Schedule a showing** em um único card.

<p align="center">
  <a href="../../assets/screenshots/oceanside-real-estate-inspector.png"><img src="../../assets/screenshots/oceanside-real-estate-inspector.png" width="720" alt="Ilustração com marcadores do Contexture na navegação, na busca, no grupo de imóveis e em cada uma das três casas. O inspetor explica a regra de 24 horas de antecedência."></a>
</p>

<p align="center"><sub>Esta ilustração mostra todos os pontos de inspeção juntos. No aplicativo, passe o mouse para revelar cada ícone. Selecione a imagem para ampliá-la.</sub></p>

### O que o servidor verifica?

O calendário pode ocultar um horário válido antes que a solicitação chegue ao servidor. A regra **Minimum notice** liga esse horário ao código de agendamento e aos testes.

<p align="center">
  <a href="https://contexture.tools/showcases/#a-showing-exactly-24-hours-away"><img src="../../assets/screenshots/oceanside-real-estate-backend.png" width="720" alt="A API recusa 23 horas de antecedência com HTTP 422 e aceita exatamente 24 horas com HTTP 200."></a>
</p>

A API recusa 23 horas de antecedência com HTTP 422 e aceita exatamente 24 horas com HTTP 200.

[Experimentar os três horários](https://contexture.tools/showcases/#a-showing-exactly-24-hours-away) · Ver o código [Node](../../examples/real-estate/apps/node/api/tours.mjs) / [Python](../../examples/real-estate/apps/python/tours.py) · [Teste de limite](../../tests/consumer-journey.test.mjs)

## Por dentro do portal do Contexture

O inspetor responde a perguntas enquanto você usa o aplicativo. No portal, você escreve as regras, vê onde elas se aplicam e revisa as mudanças propostas. Selecione qualquer captura de tela para ampliá-la.

### Encontre a regra por trás de um fluxo

Em **Business Operations**, filtre por área funcional, papel ou tela para encontrar **Book a visit**. Abra **Minimum notice** em **Business rules** para ver o texto aprovado e todas as operações que ela governa.

<p align="center">
  <a href="../../assets/screenshots/oceanside-real-estate-operations.png"><img src="../../assets/screenshots/oceanside-real-estate-operations.png" width="350" alt="Oceanside Real Estate · Operações de negócio"></a>
  <a href="../../assets/screenshots/oceanside-real-estate-business-rules.png"><img src="../../assets/screenshots/oceanside-real-estate-business-rules.png" width="350" alt="Oceanside Real Estate · Regras de negócio"></a><br>
  <sub>Operações de negócio &nbsp; · &nbsp; Regras de negócio</sub>
</p>

### Veja o que mais uma mudança afeta

**Screens and placements** conecta **My listings** ao fluxo de agendamento. **Feature explorer** mostra que agendar e reagendar compartilham as mesmas duas regras. Uma mudança no prazo de antecedência precisa de testes para ambos.

<p align="center">
  <a href="../../assets/screenshots/oceanside-real-estate-screens.png"><img src="../../assets/screenshots/oceanside-real-estate-screens.png" width="350" alt="Oceanside Real Estate · Telas e componentes"></a>
  <a href="../../assets/screenshots/oceanside-real-estate-features.png"><img src="../../assets/screenshots/oceanside-real-estate-features.png" width="350" alt="Oceanside Real Estate · Explorador de funcionalidades"></a><br>
  <sub>Telas e componentes &nbsp; · &nbsp; Explorador de funcionalidades</sub>
</p>

### Peça a um agente para revisar uma mudança

Em **Agent tasks**, escreva uma pergunta sobre reduzir o prazo de antecedência e anexe o registro **Minimum notice** para incluir suas evidências. Com um provedor configurado, execute a tarefa uma vez ou sempre que o registro mudar e depois revise o resultado.

<p align="center">
  <a href="../../assets/screenshots/oceanside-real-estate-tasks.png"><img src="../../assets/screenshots/oceanside-real-estate-tasks.png" width="460" alt="Oceanside Real Estate · Tarefas para agentes"></a><br>
  <sub>Tarefas para agentes</sub>
</p>

### Seu agente, já por dentro do assunto

O plugin inicia um [servidor Model Context Protocol (MCP)](../../contexture-developer-guide.md#cli-mcp-and-http-reference) local e somente leitura. Pergunte ao seu agente de programação:

> *Quais funcionalidades usam a regra de antecedência mínima e quais testes as cobrem?*

Ele encontra sozinho os registros relevantes, trechos do código-fonte e evidências de testes, sem que você precise caçar arquivos ou colá-los em um prompt. As pessoas gerenciam registros e revisam mudanças no portal.

## Documentação que evolui sozinha

Imagine que a equipe muda a antecedência mínima de 24 para 12 horas. Um product owner atualiza **Minimum notice** uma única vez. Todos que abrem **Schedule a showing** ou **Reschedule a showing** seguem o link até a mesma decisão. Um desenvolvedor confere os dois calendários, e um agente de programação usa essa regra para propor testes para o novo limite.

Com a atualização automática ativada, cada commit atualiza os links entre regras, código e testes. Quando o aplicativo e o guia divergem, qualquer pessoa que inspecione a funcionalidade pode sinalizar a diferença para revisão. A equipe decide se muda o comportamento ou a regra.

### De um desenvolvedor solo a uma grande organização

| Quem usa | Como o contexto compartilhado ajuda |
|---|---|
| **Desenvolvedor solo** | Retome de onde parou, mesmo em uma sessão de IA totalmente nova. Suas decisões e testes ficam junto do código. |
| **Equipe pequena** | Dê a produto, engenharia e suporte um único lugar para conferir o comportamento esperado e resolver relatos conflitantes. |
| **Grande organização** | Mantenha as regras de cada produto separadas, rastreie código compartilhado entre funcionalidades e integre novas equipes com guias versionados no Git. |

## Comece em três passos

O Contexture é instalado **no repositório Git do seu aplicativo**. Você não precisa clonar este repositório.

**Você precisa de:** Node.js 22.14+, Docker (Compose v2), Git e, opcionalmente, Codex, Claude Code ou Gemini CLI com login feito para o suporte a agentes.

**1. Instale.** Na raiz do seu aplicativo, com o Docker em execução:

```bash
npx @solo812/contexture install
```

Pressione Enter para aceitar o nome da pasta como nome do aplicativo. Quando aparecer **ready at http://127.0.0.1:4780**, abra esse endereço.

**2. Verifique.**

```bash
npx @solo812/contexture doctor
```

**3. Documente sua primeira funcionalidade.** Reabra seu agente de programação no repositório do aplicativo e peça:

```text
Use o Contexture para documentar a ação Save booking. Rastreie o botão até o
backend e encontre os testes que a cobrem. Mostre as mudanças propostas
antes de gravar qualquer coisa.
```

Revise os registros, faça commit de `contexture/`, e seus colegas recebem o mesmo guia com o mesmo comando.

[Guia completo de instalação](../get-started/pt-BR.md) · [Instalar sem npm](../manual-install.md) · [Iniciar, parar e atualizar](../operations.md) · [Experimente a demo Fieldwork](../../examples/monorepo/README.md#run-the-whole-example) · [Guia do desenvolvedor](../../contexture-developer-guide.md)

## Contribua

**PRs são bem-vindos!** Se você já perdeu uma tarde por causa de um arquivo de contexto desatualizado, venha nos ajudar a construir algo melhor.

- 🐛 Encontrou um bug? [Abra uma issue](https://github.com/solo812/Contexture/issues/new/choose) com uma reprodução pequena usando dados fictícios.
- 💡 Tem uma ideia? Abra um tópico em [Discussions](https://github.com/solo812/Contexture/discussions) ou dê um oi no [Discord](https://discord.gg/JH9fq9tNr).
- 🔧 Pronto para programar? Leia o [CONTRIBUTING.md](../../CONTRIBUTING.md), escolha uma issue e abra um pull request para `main`. Documentação, traduções, exemplos e novas integrações de stack são ótimas primeiras contribuições.

[Faça uma pergunta](https://github.com/solo812/Contexture/discussions) · [Relate um problema de segurança](../../SECURITY.md) · [Releases](https://github.com/solo812/Contexture/releases)

---

<p align="center"><sub>© 2026 solo812 · <a href="../../LICENSE">AGPL-3.0-only</a></sub></p>
<p align="center"><sub>Para licenciamento comercial, parcerias ou outros assuntos comerciais, envie um e-mail para <a href="mailto:contexture812@gmail.com">contexture812@gmail.com</a>.</sub></p>
