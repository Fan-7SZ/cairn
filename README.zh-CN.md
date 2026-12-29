<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/Fan-7SZ/cairn/main/assets/logo-dark.svg">
    <img src="https://raw.githubusercontent.com/Fan-7SZ/cairn/main/assets/logo-light.svg" alt="cairn" height="72">
  </picture>
</p>

<p align="center">面向独立开发者与 AI agent 协作的项目管理工具</p>

<p align="center">
  <a href="https://github.com/Fan-7SZ/cairn/actions/workflows/ci.yml"><img src="https://github.com/Fan-7SZ/cairn/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://www.npmjs.com/package/@fan-7sz/cairn"><img src="https://img.shields.io/npm/v/@fan-7sz/cairn" alt="npm 版本"></a>
  <a href="https://github.com/Fan-7SZ/cairn/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT 许可证"></a>
</p>

<p align="center"><a href="https://github.com/Fan-7SZ/cairn/blob/main/README.md">English</a> | 简体中文</p>

cairn 把计划、进度和文档放在一起，让每个想法都按同一套流程走到发布。你可以在网页上使用，也可以用终端命令；搭配 Claude Code、Codex 等 agent 时，cairn 自带的 skill 会让 agent 也按这套流程工作。

cairn 不是 harness。agent 仍然在你熟悉的工具里运行，cairn 负责流程和记录。没有 agent 也一样能用。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/Fan-7SZ/cairn/main/assets/zh-CN/overview-dark.png">
  <img src="https://raw.githubusercontent.com/Fan-7SZ/cairn/main/assets/zh-CN/overview-light.png" alt="现状页，列出需要留意的和正在处理的卡片">
</picture>

## 为什么做 cairn

项目变大以后，最先不够用的是注意力。同时推进的事越来越多，做到了哪里、还剩哪些、哪些在等自己决定，全靠脑子记。留下的文档又大多是写给 AI 看的，没有一份能让人看到全局。

设计和实现还容易陷入反复。设计没想清楚就开始写，写到一半发现不对，回头改设计，代码又跟着重来。几轮下来，做出来的东西离最初的想法越来越远，也说不清什么时候才算做完。

为了减少这样的反复，cairn 的工作流程受到了两方面的启发：借用项目管理中的 Story、Spike、验收标准等术语，说明要做什么、做到什么程度算完成；参考 Matt Pocock 的 [grill-me](https://github.com/mattpocock/skills/tree/main/skills/productivity/grill-me)，由 agent 一轮一轮地提问，在动手之前把细节谈清楚。整个流程从确定做什么开始，接着讨论怎么做，然后实现、验证，最后由人确认。

流程分成几步之后，每一步都要用到前面的结论：实现要看讨论的结果，验证要看验收标准。这些内容如果只留在对话里，换一个会话就用不上了，所以每一步都需要留下文档。

但进度和文档都靠人来维护，又会回到最初的问题：注意力不够用。因此，cairn 把标记、流程和文档管理放在了一起。每件事都标明走到了哪一步，相关的文档跟着它保存，不用再靠脑子记。

流程中的具体工作可以交给 agent，cairn 提供了一组 skill，指导它在每个阶段做什么、留下哪些文档。但 skill 只是说明，步骤仍然可能被漏掉，所以 cairn 还提供了一套命令行工具，由 agent 和人共用，流程的每一步都通过它来推进。条件不满足时，命令会直接拒绝，例如任务还没全部结束，就不能开始确认。这样，无论代码是交给 agent 还是自己动手写，流程都能得到执行，人的注意力也就可以集中在需要判断的事上：做什么、做成什么样、什么时候发布。

## 安装

需要 [Node.js](https://nodejs.org) 22.22 或更高版本。下面三种方式任选一种。

从 npm 安装：

```bash
npm install -g @fan-7sz/cairn
```

从 Release 下载：打开 [Releases](https://github.com/Fan-7SZ/cairn/releases) 页面，下载安装包，然后在它所在的文件夹里运行（以 1.0.0 为例）：

```bash
npm install -g ./fan-7sz-cairn-1.0.0.tgz
```

从源码编译：

```bash
git clone https://github.com/Fan-7SZ/cairn.git
cd cairn
npm ci
npm run build
npm link
```

`cairn` 命令会指向这个文件夹，安装后不要删除它。

## 新建第一个项目

在项目文件夹里运行，空文件夹和已有的仓库都可以：

```bash
cairn init
```

cairn 会询问项目名称、描述、agent 用哪个平台和项目语言，然后新建 `.cairn/` 文件夹存放数据（git 会忽略它），并放好对应平台的 skill。

在浏览器里打开项目：

```bash
cairn web
```

在网页上新建一张卡片，或者在终端里添加：

```bash
cairn box add "加深色模式" -t story
```

## 从想法到发布

每件要做的事都是一张**卡片**。它会依次经过梳理、挑进**版本**、拆成 **Task**、实现与验证、确认，最后随版本发布。途中产生的讨论、验收标准和核对记录都保存在卡片里。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/Fan-7SZ/cairn/main/assets/zh-CN/flow-dark.svg">
  <img src="https://raw.githubusercontent.com/Fan-7SZ/cairn/main/assets/zh-CN/flow-light.svg" alt="从登记到发布的流程">
</picture>

每一步怎么做、一个完整的例子，见使用文档：运行 `cairn web`，点侧栏最底部的「使用文档」。

## 搭配 agent 使用

在项目文件夹里启动 agent，直接说「梳理 C1」，或者调用 skill，例如在 Claude Code 里输入 `/cairn-refine C1`。agent 会先了解项目的现状，再一轮一轮地提问，每个问题都附上推荐的做法。下面摘自给一个博客加深色模式时的实际对话，有删节，并译成了中文：

> **You**
>
> `/cairn-refine C1`
>
> **Agent**
>
> `Skill cairn-guide` · `Bash cairn card show C1` · `Read css/style.css`
>
> Q2 - 切换控件：「让读者手动切换」需要一个控件。做成两档（浅色、深色）……还是三档（自动、浅色、深色），让读者手动切换之后还能回到「跟随系统」？
>
> ➡️ 两档：能满足写下的需求……控件也更简单
>
> **You**
>
> Q2：做成三档，自动、浅色、深色。我希望读者可以回到跟随系统。其他都按你推荐的来。

谈定的内容会写成验收标准，保存在卡片里。各个阶段用到的 skill：

| Skill | 用途 |
|---|---|
| `cairn-refine` | 谈定一张卡片做什么，写出验收标准 |
| `cairn-spike` | 还没想好做什么时，先探索一个问题 |
| `cairn-plan` | 讨论一张卡片怎么实现，拆成 Task |
| `cairn-dispatch` | 同时开发几张卡片 |
| `cairn-implement` | 实现一个 Task |
| `cairn-verify` | 验证一个 Task，或者确认一张卡片 |
| `cairn-version-check` | 发布前检查一个版本 |

cairn 为 Claude Code、Codex、dsh 和 Antigravity 分别准备了 skill，Cursor、opencode 等其他平台使用通用的一套。

默认情况下，新建版本、挑进版本、完成卡片和发布都由你来操作。运行 `cairn config` 可以调整 agent 能执行哪些命令。

## 在终端里使用

网页上的大部分操作在终端里也能做。

| 命令 | 作用 |
|---|---|
| `cairn box ls` | 列出收件箱里的新卡片 |
| `cairn box triage` | 逐张过一遍收件箱，接收进待办池 |
| `cairn pool ls` | 列出接收了的卡片和它们的状态 |
| `cairn card show C1` | 查看一张卡片，包括 Task、文档和历史 |
| `cairn version new` | 新建版本 |
| `cairn card pick C1 -i V1` | 把卡片挑进版本 |
| `cairn task ls` | 按状态列出 Task |
| `cairn card done C1 -m "结论"` | 确认之后，完成一张卡片 |
| `cairn version release V1 -m "版本说明"` | 发布版本 |
| `cairn skill sync` | 升级 cairn 之后，更新项目里的 skill |

其他命令见 `cairn --help`，每条命令后面加 `--help` 可以查看用法。

## 后续计划

- 持续更新 skill，跟进各个 agent 平台的变化
- 开发 VS Code 插件，在编辑器里使用 cairn
- 提供 MCP 服务，让 agent 可以直接调用 cairn（考虑中）

## 参与开发

```bash
git clone https://github.com/Fan-7SZ/cairn.git
cd cairn
npm ci
npm run dev -- --help   # 直接运行源码
npm run check           # 类型检查
npm run lint
npx vitest run          # 单元测试
npm run test:e2e        # 浏览器测试，需要 Google Chrome
```

## 许可证

[MIT](https://github.com/Fan-7SZ/cairn/blob/main/LICENSE)
