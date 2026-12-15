# 开始使用 Contexture

Contexture 将产品手册保存在应用的 Git 仓库中。你可以在门户、应用内或通过编程助手对照产品决策、代码和测试。Fieldwork 使用虚构数据，不发送邮件，也不处理真实付款。

[English](README.md) · [Español](es.md) · [Português (Brasil)](pt-BR.md) · [Français](fr.md) · [Deutsch](de.md) · [日本語](ja.md) · **简体中文**

## 1. 准备环境

打开终端，确认已安装 Git 并有权访问仓库。运行示例应用需要支持 BuildKit 和 Compose v2 的 Docker。如果已有本地副本，请从 Contexture 根目录开始。

```sh
git clone https://github.com/solo812/Contexture.git
cd Contexture
```

没有 Docker 时，可以用 Node.js 22.14 或更高版本检查两份手册。所有测试应通过，两个产品的变更数均应为零。这种方式不会启动门户。

```sh
(cd examples/monorepo && node --test apps/*/Features/*/tests/*.test.mjs && node scripts/prepare.mjs)
```

## 2. 启动 Fieldwork

在 Contexture 根目录中使用 Docker Compose v2 启动示例并验证两个产品。

```sh
cd examples/monorepo
docker compose up --build --wait
docker compose exec -T contexture node /verify.mjs
```

## 3. 追踪一项决策

1. [Dispatch](http://127.0.0.1:24880/dispatch) — 点击 **Save visit**，让按钮保持焦点，然后按 **Alt + Shift + C**。系统保存了上门安排，但由于缺少现场联系人，跳过了确认通知。
2. [Billing](http://127.0.0.1:24880/billing) — 保留相同的联系人设置，点击 **Record payment**。由于账单联系人已验证，收据会进入发送队列。

![追踪一项决策](../../assets/screenshots/fieldwork-dispatch.png)

[Product explorer](http://127.0.0.1:24881/) — 选择 Dispatch 或 Billing。

在同一目录中停止示例。数据卷会保留改动。

```sh
docker compose down
cd ../..
```

## 4. 选择编程助手

运行示例无需编程助手。连接自己的应用时，请安装 Codex 或 Claude Code 的命令行工具并登录。在 Codex 中使用 `$contexture:setup`，在 Claude Code 中使用 `/contexture:contexture`。如需同时安装两个客户端，请准备好两套命令行工具，并去掉 `--codex-only`。

## 5. 连接自己的应用

准备 Node.js 22.14 以上版本、npm、Python 3、Rust 1.92 以上版本、Cargo 和链接器。从 Contexture 根目录开始，把示例路径替换为另一个可信 Git 仓库的根目录，该仓库应至少有一次提交。

```sh
CTX="$PWD"
APP="/absolute/path/to/your-app"
export CONTEXTURE_HOST_ROOT="$APP"
git -C "$APP" rev-parse --show-toplevel
```

检查仓库根目录，并按实际情况调整标识及 `src` 和 `tests` 目录。下一条命令会写入 `contexture/`。所有有权读取仓库的人都能查看提交到 Git 的记录。

```sh
node "$CTX/plugins/contexture/skills/contexture-maintain/scripts/apply.mjs" \
  --root "$APP" --repo my-suite --product bookings --include src --include tests
"$CTX/contexture.rebuild.sh" --dry-run
```

检查安装计划，选择本机运行或 Docker。将私有状态保存在 Git 仓库之外。确认产品后，把以下问题发给编程助手。

```sh
"$CTX/contexture.rebuild.sh" --setup --codex-only
cd "$APP"
export CONTEXTURE_PRODUCT=bookings
"$HOME/.config/contexture/bin/contexture" status --root "$APP"
```

**Codex / Claude Code**

```text
请用 Contexture 追踪保存预订的流程，指出相应规则、代码和失败场景的测试。列出尚未验证的部分，不要修改文件。
```

## 获取帮助

启动失败时，在 `examples/monorepo` 中运行 `docker compose ps -a`。如果端口已被占用，请在启动前设置 `FIELDWORK_APP_PORT` 和 `FIELDWORK_PORT`。

请在 Discussions 中提问，通过 Issues 报告可复现的问题。[Discord 社区页面](../community.md#discord)提供邀请链接和各频道的入口。

[指南与资源](../README.md) · [Fieldwork](../../examples/monorepo/README.md) · [GitHub Discussions](https://github.com/solo812/Contexture/discussions)
