<p align="center">
  <img src="../../plugins/contexture/skills/setup/inspector/contexture-inspect.svg" width="64" height="64" alt="">
</p>
<h1 align="center">Contexture</h1>
<p align="center"><strong>让人与 AI 更好地共享上下文</strong></p>
<p align="center">
  用一份保存在 Git 中、持续更新的产品手册，取代散落各处的上下文文件。<br>
  团队在运行中的应用里阅读，编程助手通过 MCP 读取，关键规则不会被意外修改。<br>
  业务规则、功能、页面、代码和测试相互关联。
</p>
<p align="center">
  <a href="#三步快速上手"><img alt="安装 Contexture" src="https://img.shields.io/badge/安装%20Contexture-285DCD?style=for-the-badge" height="30"></a>
  <a href="https://contexture.tools/zh-CN/get-started/"><img alt="使用文档" src="https://img.shields.io/badge/%E4%BD%BF%E7%94%A8%E6%96%87%E6%A1%A3-285DCD?style=for-the-badge" height="30"></a>
  <a href="https://discord.gg/JH9fq9tNr"><img alt="加入 Discord" src="https://img.shields.io/badge/加入%20Discord-5865F2?style=for-the-badge&amp;logo=discord&amp;logoColor=white" height="30"></a>
  <a href="#参与贡献"><img alt="欢迎提交 PR" src="https://img.shields.io/badge/PR-欢迎提交-122D70?style=for-the-badge" height="30"></a>
</p>

<p align="center">
  <sub><a href="../../README.md">English</a> · <a href="es.md">Español</a> · <a href="pt-BR.md">Português (Brasil)</a> · <a href="fr.md">Français</a> · <a href="de.md">Deutsch</a> · <a href="ja.md">日本語</a> · <strong>简体中文</strong></sub>
</p>

<p align="center">
  <a href="../../assets/diagrams/before-after.svg"><img src="../../assets/diagrams/before-after.svg" width="820" alt="使用前：规则散落在七个 Markdown 文件中，编程助手按照碰巧读到的内容行事，一次无意的规则改动淹没在 15,204 行的拉取请求里。使用 Contexture 之后：锁定的规则要求智能体先提出申请，由人批准或拒绝；未锁定规则的改动照常进行，并作为参考信息展示。"></a>
</p>

## 问题所在

随着团队把越来越多的工作交给 AI 智能体，**交付质量取决于背后的上下文**。无论是人还是智能体，修改软件之前都必须了解业务规则、功能、界面流程以及近期变更。

如今，这些上下文通常散落在仓库里**几十个 Markdown 和 HTML 文件**中，外加一两张电子表格，以及某些人脑子里的记忆。它们起初是帮手，后来却成了负担：

- **没人读得下去。** 找到某段内容并确认它是否仍然有效，比直接改代码还费时间。长文件往往只被略读，例外情况就此遗漏。
- **文件被遗忘。** 人和智能体都不再更新这些文件。同一条规则的多个副本各自走样，而缺失的文档根本无从发现。
- **过时的上下文会造成损害。** 下一个智能体把过时的文件当成事实，信心十足地实现了错误的行为。
- **智能体读多了或读少了。** 它们整份读取文件，在无关细节上耗费 token；新开一个会话，又会漏掉队友昨天刚忽略过的同一个例外。
- **彼此毫无关联。** 规则既不指向它所约束的页面，也不指向实现它的代码或验证它的测试。没人能确切说出某个按钮究竟会做什么。
- **没有任何保护。** 一条关键规则只是某个文件里的又一段文字。智能体可以改掉它背后的行为，而审核者很难察觉。

## Contexture 能为你带来什么

Contexture 生成并维护**一份保存在 Git 中的共享产品手册**，由结构化、相互关联的记录组成，而非零散的文字。产品负责人用通俗语言编写规则，开发者把规则关联到代码和测试，AI 智能体在每次会话中精确获取任务所需的记录。

<p align="center">
  <a href="../../assets/diagrams/one-guide.svg"><img src="../../assets/diagrams/one-guide.svg" width="820" alt="零散、过时、重复的上下文文件被一份保存在 Git 中的 Contexture 产品手册取代。它把业务操作、功能和业务规则关联到页面、代码、测试和缺口。运行中的应用、门户和编程助手读取的是同一条记录。"></a>
</p>

这些能力合在一起，让团队以更清晰的方式理解今天的产品，并在产品演进时始终保持这种理解：

| | 你得到什么 | 如何实现 |
|---|---|---|
| **井然有序** | 产品做什么、为什么这样做，都集中在一处 | 带类型、相互关联、拥有稳定 ID 的记录遵循 **业务操作 → 功能 → 业务规则** 这条主线。页面、计算、代码路径、测试、集成、缺口和待办事项都挂在这条主线上。 |
| **易于阅读** | 不读代码也能找到答案 | 在运行中的应用里悬停任意页面、标签页、卡片或按钮，即可查看背后的规则。在门户中浏览和搜索整份手册。 |
| **保持最新** | 手册与代码同步演进 | 记录与它所描述的代码一起进行版本管理。可选在每次提交后自动刷新，智能体只更新其改动涉及的记录，不一致之处交由人来决定。 |
| **为智能体准备就绪** | 智能体从正确的事实出发 | 只读 MCP 服务器返回一份简报：相关规则、例外、缺口、代码路径，以及下一步该运行的测试。 |
| **受到保护** | 关键规则不会被意外修改 | 锁定一条规则后，智能体对它或其背后代码的修改都会暂停，等待审核。只有人才能批准。 |
| **便于审核** | 更快地检查 AI 的工作 | 变更提议会说明改什么、为什么改、影响谁。确切措辞、相关文件和测试依据一键可见。 |

### 一条记录，三处呈现

| 在哪里 | 面向谁 | 效果 |
|---|---|---|
| 🔍 **在运行中的应用里** | 所有人 | 打开上下文提示，将鼠标悬停在任意页面、标签页、卡片或按钮上，即可查看背后的规则、功能和测试。无需翻找文件。 |
| 🗂️ **在门户中** | 产品负责人、客服、QA、相关干系人 | 像阅读文档一样浏览、搜索和编辑整份产品手册，并沿着链接从业务操作追溯到规则、共享代码和测试。 |
| 🤖 **在编程助手中** | Codex、Claude Code、Gemini CLI | 内置的只读 MCP 服务器返回一份简报：相关规则、例外、缺口、代码路径，以及下一步该运行的测试。 |

**一条记录，一个标识，三类读者。** 产品负责人、开发者和智能体从同一个页面出发，会找到同一条规则和同一个已知缺口。大家可以指着同一个操作，用同一套语言讨论。

### 为什么胜过一堆上下文文件

| | 零散的 Markdown 和 HTML | Contexture |
|---|---|---|
| **结构** | 自由行文，每位作者风格各异 | 带类型、相互关联、拥有稳定 ID 的记录 |
| **查找答案** | grep、略读，然后碰运气 | 用自然语言问题、规则 ID、页面地址或文件路径搜索 |
| **便于人阅读** | 前提是你知道去哪儿找 | 一个门户，外加直接显示在熟悉页面上的提示 |
| **智能体上下文** | 整份文件，浪费 token | 范围明确的简报，需要时再提供完整依据 |
| **已决定 / 已实现 / 已测试** | 混在同一段话里 | 三个独立事实，因此已批准的规则仍可显示测试失败 |
| **缺失的知识** | 无从察觉 | 明确标注为“尚未记录”，绝不靠猜测填补 |
| **保持最新** | 悄无声息地失真 | 可选在每次提交后刷新；不一致之处进入审核收件箱 |
| **过时信息** | 下一个智能体把它当成事实 | 来源变化时重新核对依据，差异由人来裁定 |
| **关键规则** | 又一段谁都能改写的文字 | 可锁定；智能体修改之前需要人工签署批准 |
| **审核 AI 的工作** | 读 diff，猜意图 | 变更提议说明改什么、为什么改、影响谁 |

## 工作原理

1. **安装。** 在应用仓库中运行一条命令。Contexture 在本地 Docker 中运行门户和 API，并为你的编程助手注册插件。
2. **记录。** 让编程助手记录某个操作、某个页面或整个领域。它会从界面追踪到后端，找到相关测试并提出记录建议。写入任何内容之前，都由你先审核。
3. **提交。** 记录以 JSON 形式保存在仓库的 `contexture/` 下，因此知识会与它所描述的代码一起审核、版本管理和分支。不会写入任何密钥或客户数据。
4. **随处使用。** 在开发构建中打开提示，浏览门户，让每个智能体会话都通过 MCP 获取范围明确的简报。
5. **持续更新。** 随着产品演进，智能体只更新其改动涉及的记录。应用与手册的不一致会进入审核，由人来决定。**智能体无法批准受保护的规则。每项决定都用只有人知道的口令签署。**

Contexture **本地优先**，适用于**任何技术栈**：检查器是基于 HTML 的纯 JavaScript，只在开发构建中加载，绝不会进入生产环境。即使停止 Contexture，你的应用也完全照常运行。

## 三步快速上手

Contexture 安装在**你的应用的 Git 仓库**中，无需克隆本仓库。

**你需要：** Node.js 22.14+、Docker（Compose v2）、Git；如需智能体支持，可选择登录 Codex、Claude Code 或 Gemini CLI。

**1. 安装。** 确保 Docker 正在运行，在应用根目录执行：

```bash
npx @solo812/contexture install
```

按回车键，将文件夹名称作为应用名称。看到 **ready at http://127.0.0.1:4780** 后，打开该地址。

**2. 检查。**

```bash
npx @solo812/contexture doctor
```

**3. 记录你的第一个功能。** 在应用仓库中重新打开编程助手，然后输入：

```text
请用 Contexture 记录“保存预订”操作。从按钮追踪到后端，并找出覆盖它的测试。
在写入任何内容之前，先把拟议的修改展示给我。
```

审核这些记录并提交 `contexture/`，你的队友用同一条命令就能获得同一份手册。

[完整安装指南](../get-started/zh-CN.md) · [不使用 npm 安装](../manual-install.md) · [启动、停止与升级](../operations.md) · [试用 Fieldwork 演示](../../examples/monorepo/README.md#run-the-whole-example) · [开发者指南](../../contexture-developer-guide.md)

## 看清一个操作会做什么

在这个虚构的例子中，一位买家想在明天上午 10 点看房，而现在是今天上午 10 点。**为什么智能体约不了这个时间？**

使用开关**打开或关闭上下文提示**。将鼠标悬停在房源列表上可查看整组规则，也可以检查单张卡片上的 **Schedule a showing**。检查器会指出 **Minimum notice** 规则，显示产品行为与规则不一致，并链接到相关代码和测试。

<p align="center">
  <a href="../../assets/screenshots/oceanside-real-estate-inspector.png"><img src="../../assets/screenshots/oceanside-real-estate-inspector.png" width="720" alt="示意图展示了导航、搜索、房源列表以及三套房源上的 Contexture 标记。检查器说明了提前 24 小时预约的规则。"></a>
</p>

<p align="center"><sub>此示意图同时展示了所有检查点。在应用中，悬停即可显示各个图标。点击图片可放大。</sub></p>

### 服务器如何判断能否预约？

示意图中的日历要求提前*超过* 24 小时，而 **Minimum notice** 规则要求*至少*提前 24 小时。沿着这条规则进入预约代码，就能看到请求到达服务器时会发生什么。

<p align="center">
  <a href="https://contexture.tools/showcases/#a-showing-exactly-24-hours-away"><img src="../../assets/screenshots/oceanside-real-estate-backend.png" width="720" alt="提前 23 小时预约时，API 拒绝请求并返回 HTTP 422。提前整整 24 小时时，API 接受请求并返回 HTTP 200。"></a>
</p>

提前 23 小时预约时，API 拒绝请求并返回 HTTP 422。提前整整 24 小时时，API 接受请求并返回 HTTP 200。只在 25 小时处做测试，会漏掉这个日历缺陷。

[试试三个预约时段](https://contexture.tools/showcases/#a-showing-exactly-24-hours-away) · 查看代码 [Node](../../examples/real-estate/apps/node/api/tours.mjs) / [Python](../../examples/real-estate/apps/python/tours.py) · [边界测试](../../tests/consumer-journey.test.mjs)

## 保护真正重要的规则

大多数规则应当保持易于修改，但少数规则绝不能被意外改动。把这些规则**锁定**。此后，智能体对该规则或实现它的文件所做的修改都会被拦下，智能体改为提出变更提议。由人以业务语言阅读提议，然后批准或拒绝。

未锁定的规则不会被拦下。智能体按需修改，新的措辞会记录为一次规则修订，你可以稍后在 **Review changes** 中对照当前措辞和提议措辞进行核对。

<p align="center">
  <a href="../../assets/diagrams/rule-protection.svg"><img src="../../assets/diagrams/rule-protection.svg" width="820" alt="智能体尝试修改一条已锁定的规则或实现它的文件。修改被拦下，智能体收到该规则审核页面的链接。智能体提出改什么、为什么改、影响谁。由人批准或拒绝，并用私人口令签署。获批的工作可在 24 小时内继续进行，CI 可以审计结果。如果规则未锁定，修改照常进行，新的措辞连同原因被记录下来，负责人稍后在 Review changes 中对照当前措辞和提议措辞。"></a>
</p>

**只有已锁定的规则需要审批。** 选择 **Lock** 可保护规则不被意外修改，**Unlock** 则让规则可以继续演进。两项操作都不需要口令。

在 Oceanside Realty 演示中，打开 **Business rules → Change approvals needed**，选择一条规则，先对比变更前后的规则并查看影响，再批准或拒绝。**History** 会保留之前的决定。 [Oceanside Realty · Docker Compose](../../examples/real-estate/README.md)

<a href="../../assets/screenshots/oceanside-realty-review.png"><img alt="规则审核" src="../../assets/screenshots/oceanside-realty-review.png" width="350"></a>
<a href="../../assets/screenshots/oceanside-realty-map.png"><img alt="产品关系图" src="../../assets/screenshots/oceanside-realty-map.png" width="350"></a>
<a href="../../assets/screenshots/oceanside-realty-rule.png"><img alt="已锁定的业务规则" src="../../assets/screenshots/oceanside-realty-rule.png" width="350"></a>

<a href="../../assets/screenshots/oceanside-realty-blade.png"><img alt="检查器" src="../../assets/screenshots/oceanside-realty-blade.png" width="350"></a>
<a href="../../assets/screenshots/oceanside-realty-generated.png"><img alt="测试" src="../../assets/screenshots/oceanside-realty-generated.png" width="350"></a>

[规则审批如何运作](../change-approvals.md) · [检查部署前的手册](../deployment.md)

## Contexture 门户一览

检查器在你使用应用时解答疑问；在门户中，你可以编写规则、查看规则的适用范围，并审核变更提议。点击任意截图可放大。

### 找到工作流程背后的规则

在 **Business Operations** 中，按功能领域、角色或页面筛选，找到 **Book a visit**。在 **Business rules** 中打开 **Minimum notice**，查看已批准的措辞以及它约束的每一个业务操作。

<p align="center">
  <a href="../../assets/screenshots/oceanside-real-estate-operations.png"><img src="../../assets/screenshots/oceanside-real-estate-operations.png" width="350" alt="Oceanside Real Estate · 业务操作"></a>
  <a href="../../assets/screenshots/oceanside-real-estate-business-rules.png"><img src="../../assets/screenshots/oceanside-real-estate-business-rules.png" width="350" alt="Oceanside Real Estate · 业务规则"></a><br>
  <sub>业务操作 &nbsp; · &nbsp; 业务规则</sub>
</p>

### 看清一处改动还会影响什么

**Screens and placements** 将 **My listings** 与预约工作流程关联起来。**Feature explorer** 显示预约和改约共用同样的两条规则。修改提前预约时长时，两者都需要测试。

<p align="center">
  <a href="../../assets/screenshots/oceanside-real-estate-screens.png"><img src="../../assets/screenshots/oceanside-real-estate-screens.png" width="350" alt="Oceanside Real Estate · 页面与组件"></a>
  <a href="../../assets/screenshots/oceanside-real-estate-features.png"><img src="../../assets/screenshots/oceanside-real-estate-features.png" width="350" alt="Oceanside Real Estate · 功能浏览器"></a><br>
  <sub>页面与组件 &nbsp; · &nbsp; 功能浏览器</sub>
</p>

### 让智能体审查一项变更

在 **Agent tasks** 中，起草一个关于缩短提前预约时长的问题，并附上 **Minimum notice** 记录以带上其依据。配置提供商后，可以运行一次任务，或在记录变更时自动运行，然后审核结果。

<p align="center">
  <a href="../../assets/screenshots/oceanside-real-estate-tasks.png"><img src="../../assets/screenshots/oceanside-real-estate-tasks.png" width="460" alt="Oceanside Real Estate · 智能体任务"></a><br>
  <sub>智能体任务</sub>
</p>

### 你的编程助手，早已了然于胸

插件会启动一个本地只读的 [Model Context Protocol (MCP) 服务器](../../contexture-developer-guide.md#cli-mcp-and-http-reference)。向你的编程助手提问：

> *哪些功能使用了最短提前预约规则？有哪些测试覆盖它们？*

它会自行找到相关记录、源码片段和测试依据，无需你四处翻找文件再粘贴到提示词中。人则在门户中管理记录、审核变更。

## 自我演进的文档

假设团队把最短提前预约时间从 24 小时改为 12 小时。产品负责人只需更新一次 **Minimum notice**。任何打开 **Schedule a showing** 或 **Reschedule a showing** 的人，都会沿着链接找到同一项决策。开发者检查两个日历，编程助手则依据这条规则为新的截止时间提出测试建议。

启用自动刷新后，每次提交都会更新规则、代码和测试之间的关联。当应用与手册不一致时，任何检查该功能的人都可以标记差异并提交审核。是改行为还是改规则，由团队决定。

## 包含哪些功能

### 面向产品负责人、干系人和非技术团队

以下所有内容都直接在产品中编写和管理，无需写代码。

| 功能 | 你的收获 |
|---|---|
| **功能领域与功能** | 将相关功能归组，并查看用户在哪里使用它们。 |
| **业务操作** | 描述每个工作流程：由谁执行、如何开始、如何结束、如何失败。 |
| **业务规则** | 以稳定 ID 编写一次规则，并关联到它约束的每项功能。 |
| **规则锁定与审批** | 锁定关键规则，然后对每项变更提议做出批准或拒绝，决定经过签署并保留历史。 |
| **第三方集成** | 说明某项服务会收到哪些数据，以及它出故障时会发生什么。 |
| **页面与计算** | 了解每个页面和标签页的用途，以及上面每个数字是如何算出来的。 |
| **应用内上下文提示** | 打开提示，查看页面、区块或按钮背后的规则。 |
| **审核收件箱** | 将反馈的实际行为与约定规则对比，并批准变更的确切措辞。 |
| **缺口、待办与想法** | 把未解决的问题放在所属功能下，而不是放进一个没人看的独立跟踪工具。 |

### 面向开发者和编程助手

| 功能 | 你的收获 |
|---|---|
| **以已批准的规则为起点** | 智能体从已批准的规则和已知例外出发，而不是从代码里猜。 |
| **内置 MCP 服务器** | 智能体可按问题、规则 ID、页面地址或文件路径搜索当前工作区。 |
| **共享的智能体上下文** | Codex、Claude Code 和 Gemini CLI 获得相同的决策、源码引用和测试。 |
| **编辑前保护** | 受支持的智能体写入已锁定规则的文件时会被拦下，并附上审核链接。发布审计会捕获本地钩子遗漏的情况。 |
| **开发检查器** | 在使用应用的同时，把页面、视图、组件或区域追溯到对应的规则、调用路径和测试。 |
| **自动生成文档** | 启用可选的[提交后钩子](../../contexture-developer-guide.md#plugin-and-skills-index)，在每次提交后[刷新参考文档](../../contexture-developer-guide.md#what-every-refresh-generates)。 |
| **架构图与时序图** | 探索系统结构，并根据已记录的步骤和追踪到的调用生成图表。 |
| **变更影响分析** | 修改共享函数之前，先看清所有调用它的功能。 |
| **测试覆盖** | 查看哪些规则有测试，以及哪里可能出现未被发现的回归。 |
| **智能体任务** | 配置提供商后，可按需或在记录变更时请求分析。 |

### 从个人开发者到大型组织

| 谁在使用 | 共享上下文带来的帮助 |
|---|---|
| **个人开发者** | 即使开启全新的 AI 会话，也能从上次中断的地方继续。你的决策和测试始终与代码同在。 |
| **小型团队** | 让产品、研发和客服在同一个地方确认预期行为，化解相互矛盾的反馈。 |
| **大型组织** | 让各产品的规则各自独立，跨功能追踪共享代码，并通过 Git 中带版本的手册帮助新团队快速上手。 |

## Contexture 用 Contexture 开发

Contexture 自身的开发也运行在它自己的 Contexture 实例之下。[`contexture/`](../../contexture/products/contexture/) 中的产品手册记录了这套代码的规则、功能、测试和决策，编程助手在修改前会先查阅。锁定的规则会拦下对其实现代码的修改，直到负责人批准。实现决策会被记录下来，供负责人事后审阅。

## 参与贡献

**欢迎提交 PR！** 如果你也曾因为一个过时的上下文文件白白浪费一个下午，欢迎和我们一起打造更好的方案。

- 🐛 发现了 bug？请[提交 issue](https://github.com/solo812/Contexture/issues/new/choose)，并附上使用虚构数据的最小复现。
- 💡 有新想法？在 [Discussions](https://github.com/solo812/Contexture/discussions) 发起讨论，或来 [Discord](https://discord.gg/JH9fq9tNr) 打个招呼。
- 🔧 准备写代码？请阅读 [CONTRIBUTING.md](../../CONTRIBUTING.md)，挑选一个 issue，然后向 `main` 发起 pull request。文档、翻译、示例和新技术栈集成都是很好的入门贡献。

[提问](https://github.com/solo812/Contexture/discussions) · [报告安全问题](../../SECURITY.md) · [版本发布](https://github.com/solo812/Contexture/releases)

---

<p align="center"><sub>© 2026 solo812 · <a href="../../LICENSE">AGPL-3.0-only</a></sub></p>
<p align="center"><sub>如需商业授权、合作或其他商务咨询，请发送邮件至 <a href="mailto:contexture812@gmail.com">contexture812@gmail.com</a>。</sub></p>
