<p align="center"><img src="../../plugins/contexture/skills/setup/inspector/contexture-inspect.svg" width="60" height="60" alt=""></p>
<h1 align="center">Contexture</h1>
<p align="center"><strong>É um erro ou o sistema deveria funcionar assim?</strong></p>
<p align="center">
  <a href="https://discord.gg/JH9fq9tNr"><img alt="Entre no Discord" src="https://img.shields.io/badge/Discord-5865F2?style=for-the-badge&amp;logo=discord&amp;logoColor=white" height="36"></a>
</p>

<p align="center">
  <sub><a href="../../README.md">English</a> · <a href="es.md">Español</a> · <strong>Português (Brasil)</strong> · <a href="fr.md">Français</a> · <a href="de.md">Deutsch</a> · <a href="ja.md">日本語</a> · <a href="zh-CN.md">简体中文</a></sub>
</p>

Para responder a um chamado, você acaba procurando uma decisão em uma conversa antiga, lendo o código e perguntando o que foi testado. O Contexture reúne as regras de cada funcionalidade, as telas, o código e os testes em um manual que fica no repositório Git do seu aplicativo.

**O suporte pode autorizar um reembolso de exatamente 500 dólares?** Neste exemplo fictício, a regra permite o reembolso, mas o código exige aprovação da gerência. Nenhum teste cobre esse valor exato.

![O explorador mostra a divergência na aprovação do reembolso.](../../assets/screenshots/explorer-desktop.png)

**E se o limite subir para 750 dólares?** Em **View impact**, compare o erro atual no valor de 500 dólares com os casos que mudariam pela nova regra. A simulação não altera o aplicativo.

![Comparação dos resultados da regra atual, do código e do limite proposto.](../../assets/screenshots/explorer-impact.png)

## [Primeiros passos com o Contexture](../get-started/pt-BR.md)

O Fieldwork usa dados fictícios. Você pode testar o exemplo sem assistente nem chave de API. Ele não envia e-mails nem processa pagamentos.

Na raiz do Contexture, inicie o exemplo com Docker Compose v2 e verifique os dois produtos.

```sh
cd examples/monorepo
docker compose up --build --wait
docker compose exec -T contexture node /verify.mjs
```

[Dispatch](http://127.0.0.1:24880/dispatch) · [Billing](http://127.0.0.1:24880/billing)

Clique em **Save visit** e, com o foco no botão, pressione **Alt + Shift + C**. A visita é salva sem confirmação porque falta o contato do local. Clique em **Record payment** com os mesmos dados. O recibo entra na fila porque o contato de cobrança foi verificado.

![Acompanhe uma decisão](../../assets/screenshots/fieldwork-dispatch.png)

![No Billing, o inspetor mostra por que o recibo entra na fila para o contato de cobrança verificado.](../../assets/screenshots/fieldwork-billing.png)

Encerre o exemplo na mesma pasta. Os volumes preservam suas alterações. `docker compose down`

## O que mais pode mudar?

Neste outro exemplo fictício, 52 funcionalidades usam o mesmo código de notificações. Agendar uma visita pode gerar uma confirmação. Cancelar a visita deve interromper os lembretes que já estão na fila.

![Funcionalidades agrupadas pelo comportamento esperado das notificações.](../../assets/screenshots/explorer-callers.png)

## O que os testes verificam?

No Dispatch, o teste verifica se a visita foi salva com um aviso. **Not run** indica que ainda não há resultado registrado para essa versão.

![O teste mostra os contatos, a ação e a verificação no código.](../../assets/screenshots/fieldwork-test.png)

Com **Report & investigate**, você pode encaminhar o caso para a pessoa responsável pelo produto. Ela verá a decisão em vigor e o que ainda precisa de verificação.

![Relato sobre a confirmação de uma visita aguardando uma decisão.](../../assets/screenshots/fieldwork-review.png)

## Escolha um assistente de programação

O exemplo dispensa assistente. Para seu aplicativo, instale a CLI do Codex ou Claude Code e faça login. Use `$contexture:setup` no Codex ou `/contexture:contexture` no Claude Code. Para instalar ambos os clientes, instale as duas CLIs e omita `--codex-only`.

```text
Use o Contexture para rastrear como uma reserva é salva. Mostre a regra, o código e o teste do caso de falha. Indique o que falta verificar sem alterar arquivos.
```

Para conectar seu aplicativo, siga o [guia de instalação](../get-started/pt-BR.md). Quem tem acesso ao repositório pode ler os registros e trechos de código incluídos no Git.

## Guias e recursos

[Primeiros passos com o Contexture](../get-started/pt-BR.md) · [Fieldwork](../../examples/monorepo/README.md) · [CLI / MCP](../../contexture-developer-guide.md#cli-mcp-and-http-reference) · [GitHub Releases](https://github.com/solo812/Contexture/releases) · [Contexture Internal Use License](../../LICENSE)

Use Discussions para perguntas e Issues para erros reproduzíveis. A [página do Discord](../community.md#discord) traz o convite e os canais do projeto.

[GitHub Discussions](https://github.com/solo812/Contexture/discussions) · [Issues](https://github.com/solo812/Contexture/issues/new/choose) · [CONTRIBUTING](../../CONTRIBUTING.md) · [SECURITY](../../SECURITY.md)
