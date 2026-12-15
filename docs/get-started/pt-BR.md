# Primeiros passos com o Contexture

O Contexture mantém o manual do produto no repositório Git do aplicativo. Compare decisões, código e testes no portal, no aplicativo ou com um assistente. O Fieldwork usa dados fictícios e não envia e-mails nem processa pagamentos.

[English](README.md) · [Español](es.md) · **Português (Brasil)** · [Français](fr.md) · [Deutsch](de.md) · [日本語](ja.md) · [简体中文](zh-CN.md)

## 1. Prepare o computador

Abra um terminal com Git e acesso ao repositório. Para ver os aplicativos, use Docker com BuildKit e Compose v2. Se já tiver uma cópia, comece na raiz do Contexture.

```sh
git clone https://github.com/solo812/Contexture.git
cd Contexture
```

Sem Docker, use Node.js 22.14 ou superior para validar os manuais. Os testes devem passar e os dois produtos devem aparecer sem alterações. Essa opção não inicia o portal.

```sh
(cd examples/monorepo && node --test apps/*/Features/*/tests/*.test.mjs && node scripts/prepare.mjs)
```

## 2. Inicie o Fieldwork

Na raiz do Contexture, inicie o exemplo com Docker Compose v2 e verifique os dois produtos.

```sh
cd examples/monorepo
docker compose up --build --wait
docker compose exec -T contexture node /verify.mjs
```

## 3. Acompanhe uma decisão

1. [Dispatch](http://127.0.0.1:24880/dispatch) — Clique em **Save visit** e, com o foco no botão, pressione **Alt + Shift + C**. A visita é salva sem confirmação porque falta o contato do local.
2. [Billing](http://127.0.0.1:24880/billing) — Clique em **Record payment** com os mesmos dados. O recibo entra na fila porque o contato de cobrança foi verificado.

![Acompanhe uma decisão](../../assets/screenshots/fieldwork-dispatch.png)

[Product explorer](http://127.0.0.1:24881/) — Escolha Dispatch ou Billing.

Encerre o exemplo na mesma pasta. Os volumes preservam suas alterações.

```sh
docker compose down
cd ../..
```

## 4. Escolha um assistente de programação

O exemplo dispensa assistente. Para seu aplicativo, instale a CLI do Codex ou Claude Code e faça login. Use `$contexture:setup` no Codex ou `/contexture:contexture` no Claude Code. Para instalar ambos os clientes, instale as duas CLIs e omita `--codex-only`.

## 5. Conecte seu aplicativo

Use Node.js 22.14+, npm, Python 3, Rust 1.92+, Cargo e um linker. Na raiz do Contexture, substitua o caminho pela raiz de outro repositório Git confiável com pelo menos um commit.

```sh
CTX="$PWD"
APP="/absolute/path/to/your-app"
export CONTEXTURE_HOST_ROOT="$APP"
git -C "$APP" rev-parse --show-toplevel
```

Confira a raiz. Ajuste as chaves e pastas `src` e `tests`. O comando grava em `contexture/`. Quem tiver acesso ao repositório poderá ler os registros incluídos no Git.

```sh
node "$CTX/plugins/contexture/skills/contexture-maintain/scripts/apply.mjs" \
  --root "$APP" --repo my-suite --product bookings --include src --include tests
"$CTX/contexture.rebuild.sh" --dry-run
```

Revise o plano e escolha execução nativa ou Docker. Mantenha o estado privado fora do Git. Confira o produto e envie a pergunta no chat do assistente.

```sh
"$CTX/contexture.rebuild.sh" --setup --codex-only
cd "$APP"
export CONTEXTURE_PRODUCT=bookings
"$HOME/.config/contexture/bin/contexture" status --root "$APP"
```

**Codex / Claude Code**

```text
Use o Contexture para rastrear como uma reserva é salva. Mostre a regra, o código e o teste do caso de falha. Indique o que falta verificar sem alterar arquivos.
```

## Ajuda

Se a inicialização falhar, execute `docker compose ps -a` em `examples/monorepo`. Para mudar as portas, defina `FIELDWORK_APP_PORT` e `FIELDWORK_PORT` antes de iniciar o exemplo.

Use Discussions para perguntas e Issues para erros reproduzíveis. A [página do Discord](../community.md#discord) traz o convite e os canais do projeto.

[Guias e recursos](../README.md) · [Fieldwork](../../examples/monorepo/README.md) · [GitHub Discussions](https://github.com/solo812/Contexture/discussions)
