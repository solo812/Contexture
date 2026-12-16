<p align="center"><img src="../../plugins/contexture/skills/setup/inspector/contexture-inspect.svg" width="60" height="60" alt=""></p>
<h1 align="center">Contexture</h1>
<p align="center"><strong>这是程序出错了，还是原本就该这样？</strong></p>
<p align="center">
  <a href="https://discord.gg/JH9fq9tNr"><img alt="加入 Discord" src="https://img.shields.io/badge/Discord-5865F2?style=for-the-badge&amp;logo=discord&amp;logoColor=white" height="36"></a>
</p>

<p align="center">
  <sub><a href="../../README.md">English</a> · <a href="es.md">Español</a> · <a href="pt-BR.md">Português (Brasil)</a> · <a href="fr.md">Français</a> · <a href="de.md">Deutsch</a> · <a href="ja.md">日本語</a> · <strong>简体中文</strong></sub>
</p>

为了回答一个客服问题，你可能得翻出旧工单里的决定、找到对应的代码，还得问测试人员当时测了哪些情况。Contexture 把每项功能的业务规则与界面、代码和测试关联起来，整理成一份可搜索的产品手册，保存在应用的 Git 仓库中。

**客服能直接处理正好 500 美元的退款吗？** 在这个虚构示例中，已批准的规则允许这样做，但代码要求经理审批。没有测试覆盖恰好 500 美元的情况。

![产品浏览器展示退款审批规则与代码之间的差异](../../assets/screenshots/explorer-desktop.png)

**如果把上限提高到 750 美元，会有什么变化？** 打开 **View impact**，就能区分恰好 500 美元时已经存在的问题和新规则会影响的其他金额。预览不会改变应用的行为。

![当前规则、代码和新上限下的退款结果对比。](../../assets/screenshots/explorer-impact.png)

## [开始使用 Contexture](../get-started/zh-CN.md)

Fieldwork 使用虚构数据，无需编程助手或 API 密钥。示例不会发送邮件，也不会处理真实付款。

在 Contexture 根目录中使用 Docker Compose v2 启动示例并验证两个产品。

```sh
cd examples/monorepo
docker compose up --build --wait
docker compose exec -T contexture node /verify.mjs
```

[Dispatch](http://127.0.0.1:24880/dispatch) · [Billing](http://127.0.0.1:24880/billing)

点击 **Save visit**，让按钮保持焦点，然后按 **Alt + Shift + C**。系统保存了上门安排，但由于缺少现场联系人，跳过了确认通知。保留相同的联系人设置，点击 **Record payment**。由于账单联系人已验证，收据会进入发送队列。

![追踪一项决策](../../assets/screenshots/fieldwork-dispatch.png)

![Billing 的检查器解释了为什么收据会进入队列，等待发送给已验证的账单联系人。](../../assets/screenshots/fieldwork-billing.png)

在同一目录中停止示例。数据卷会保留改动。 `docker compose down`

## 改动还会影响哪些功能？

在另一个虚构示例中，52 项功能共用同一段通知代码。安排上门服务时可以发送确认通知，取消时还必须停止队列中等待发送的提醒。

![按照通知规则分组的功能列表。](../../assets/screenshots/explorer-callers.png)

## 测试到底检查了什么？

Dispatch 的测试检查系统是否在保存上门安排的同时显示警告。**Not run** 表示这个版本还没有对应的测试结果记录。

![测试记录显示联系人条件、操作和代码中的断言。](../../assets/screenshots/fieldwork-test.png)

通过 **Report & investigate** 提交问题后，产品负责人可以查看当前规则和仍需验证的项目，再决定是否修改。

![等待产品负责人处理的上门确认通知问题。](../../assets/screenshots/fieldwork-review.png)

## 选择编程助手

运行示例无需编程助手。连接自己的应用时，请安装 Codex 或 Claude Code 的命令行工具并登录。在 Codex 中使用 `$contexture:setup`，在 Claude Code 中使用 `/contexture:contexture`。如需同时安装两个客户端，请准备好两套命令行工具，并去掉 `--codex-only`。

```text
请用 Contexture 追踪保存预订的流程，指出相应规则、代码和失败场景的测试。列出尚未验证的部分，不要修改文件。
```

要连接自己的应用，请参阅[安装指南](../get-started/zh-CN.md)。能访问仓库的人都可以阅读提交到 Git 的记录和代码片段。

## 指南与资源

[开始使用 Contexture](../get-started/zh-CN.md) · [Fieldwork](../../examples/monorepo/README.md) · [CLI / MCP](../../contexture-developer-guide.md#cli-mcp-and-http-reference) · [GitHub Releases](https://github.com/solo812/Contexture/releases) · [Contexture Internal Use License](../../LICENSE)

请在 Discussions 中提问，通过 Issues 报告可复现的问题。[Discord 社区页面](../community.md#discord)提供邀请链接和各频道的入口。

[GitHub Discussions](https://github.com/solo812/Contexture/discussions) · [Issues](https://github.com/solo812/Contexture/issues/new/choose) · [CONTRIBUTING](../../CONTRIBUTING.md) · [SECURITY](../../SECURITY.md)
