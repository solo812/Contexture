# 开始使用 Contexture

在 macOS 或 Linux 上打开应用的 Git 根目录。需要 Git、Node.js 22.14 或更高版本、npm、curl、tar 和带 Compose v2+ 的 Docker。

[English](README.md) · [Español](es.md) · [Português (Brasil)](pt-BR.md) · [Français](fr.md) · [Deutsch](de.md) · [日本語](ja.md) · **简体中文**

## 1. 检查环境

```bash
git rev-parse --show-toplevel
node --version
npm --version
docker compose version
docker info --format '{{.ServerVersion}}'
```

## 2. 安装 Contexture

使用团队指定的版本。如果团队没有指定版本，则安装最新稳定版。

```bash
npx @solo812/contexture up
```

如需指定版本，请将 `x.x` 替换为已发布的版本号，改用下面的命令。

```bash
npx @solo812/contexture install x.x
```

使用 `install` 时，如提示输入应用名称，输入 `helloworld` 或项目名称。请在可信的个人专用电脑上打开终端显示的本地地址。

## 3. 验证安装

```bash
npx @solo812/contexture status
npx @solo812/contexture doctor
```

`Atlas, API, handbook and private schema checks passed`

## 4. 记录一项功能

在项目中打开 Codex、Claude Code 或 Gemini CLI。发送请求前，请检查 `contexture/manifest.json` 中的范围。

```text
请用 Contexture 从界面操作追踪到相关测试，先展示建议的更改，再等我确认后写入文件。
```

[Fieldwork](../../examples/monorepo/README.md) · [Docker Compose (EN)](../manual-install.md) · [CLI (EN)](../operations.md)
