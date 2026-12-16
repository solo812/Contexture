<p align="center"><img src="../../plugins/contexture/skills/setup/inspector/contexture-inspect.svg" width="60" height="60" alt=""></p>
<h1 align="center">Contexture</h1>
<p align="center"><strong>让团队和 AI 智能体共享产品上下文</strong></p>
<p align="center">
  <a href="https://discord.gg/JH9fq9tNr"><img alt="加入 Discord" src="https://img.shields.io/badge/Discord-5865F2?style=for-the-badge&amp;logo=discord&amp;logoColor=white" height="36"></a>
</p>

<p align="center">
  <sub><a href="../../README.md">English</a> · <a href="es.md">Español</a> · <a href="pt-BR.md">Português (Brasil)</a> · <a href="fr.md">Français</a> · <a href="de.md">Deutsch</a> · <a href="ja.md">日本語</a> · <strong>简体中文</strong></sub>
</p>

为了回答一个客服问题，你可能得翻出旧工单里的决定、找到对应的代码，还得问测试人员当时测了哪些情况。Contexture 把每项功能的业务规则与界面、代码和测试关联起来，整理成一份可搜索的产品手册，保存在应用的 Git 仓库中。

## 在 Contoso Real Estate 示例应用中使用 Contexture

在这个虚构的房产应用中，选择“Schedule a showing”即可查看预约看房的规则。

<p align="center">
  <a href="../../assets/screenshots/contoso-inspector.png"><img src="../../assets/screenshots/contoso-inspector.png" width="720" alt="示意图展示了导航、搜索、房源列表及每套房源的 Contexture 图标。侧栏说明了提前 24 小时预约的规则。"></a>
</p>

规则允许提前整整 24 小时预约，但日历却隐藏了这个时段。

### Contexture · Contoso Real Estate

<p align="center">
  <a href="../../assets/screenshots/contoso-operations.png"><img src="../../assets/screenshots/contoso-operations.png" width="350" alt="Contoso Real Estate · 业务操作"></a>
  <a href="../../assets/screenshots/contoso-business-rules.png"><img src="../../assets/screenshots/contoso-business-rules.png" width="350" alt="Contoso Real Estate · 业务规则"></a><br>
  <sub>业务操作 &nbsp; · &nbsp; 业务规则</sub>
</p>

<p align="center">
  <a href="../../assets/screenshots/contoso-screens.png"><img src="../../assets/screenshots/contoso-screens.png" width="350" alt="Contoso Real Estate · 页面与组件"></a>
  <a href="../../assets/screenshots/contoso-features.png"><img src="../../assets/screenshots/contoso-features.png" width="350" alt="Contoso Real Estate · 功能浏览器"></a><br>
  <sub>页面与组件 &nbsp; · &nbsp; 功能浏览器</sub>
</p>

<p align="center">
  <a href="../../assets/screenshots/contoso-tasks.png"><img src="../../assets/screenshots/contoso-tasks.png" width="460" alt="Contoso Real Estate · 智能体任务"></a><br>
  <sub>智能体任务</sub>
</p>

## [开始使用 Contexture](../get-started/zh-CN.md)

Fieldwork 使用虚构数据，无需编程助手或 API 密钥。示例不会发送邮件，也不会处理真实付款。

[Fieldwork](../../examples/monorepo/README.md#run-the-whole-example)

## 选择编程助手

运行示例无需编程助手。连接自己的应用时，请安装 Codex 或 Claude Code 的命令行工具并登录。在 Codex 中使用 `$contexture:setup`，在 Claude Code 中使用 `/contexture:contexture`。如需同时安装两个客户端，请准备好两套命令行工具，并去掉 `--codex-only`。

```text
请用 Contexture 追踪保存预订的流程，指出相应规则、代码和失败场景的测试。列出尚未验证的部分，不要修改文件。
```

要连接自己的应用，请参阅[安装指南](../get-started/zh-CN.md)。能访问仓库的人都可以阅读提交到 Git 的记录和代码片段。

## 指南与资源

[开始使用 Contexture](../get-started/zh-CN.md) · [Fieldwork](../../examples/monorepo/README.md) · [CLI / MCP](../../contexture-developer-guide.md#cli-mcp-and-http-reference) · [GitHub Releases](https://github.com/solo812/Contexture/releases) · [AGPL-3.0-only](../../LICENSE)

请在 Discussions 中提问，通过 Issues 报告可复现的问题。[Discord 社区页面](../community.md#discord)提供邀请链接和各频道的入口。

[GitHub Discussions](https://github.com/solo812/Contexture/discussions) · [Issues](https://github.com/solo812/Contexture/issues/new/choose) · [CONTRIBUTING](../../CONTRIBUTING.md) · [SECURITY](../../SECURITY.md)
