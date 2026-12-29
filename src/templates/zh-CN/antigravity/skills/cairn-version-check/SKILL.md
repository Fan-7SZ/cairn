---
name: cairn-version-check
description: 在 cairn 管理的项目里，版本的卡片都结束之后检查、确认达成、勾检查点、发布时使用。用户说"检查 <版本>""<版本> 能发了吗""发布 <版本>"或显式 /cairn-version-check 时加载。照目标和怎样算达成逐条核，写核对记录，再过一遍检查点；命令按档位跑。
---

# 版本的检查和发布（cairn）

本 skill 管版本的检查和发布：卡片都结束之后，用户要检查时，核目标、确认达成、过检查点、发布。核 Task 和卡片用 `cairn-verify`；定义版本、合并版本在 `cairn-guide` 里，见第 1 节。

红线：不改项目代码，不加卡片，不替用户挑卡。可以写的：版本目录的 `checks/` 里的核对记录；`version.json`（补缺内容、写法有小毛病的条目）；`gates.json` 里的勾选（照 `version check` 的档位，第 3 节）。

## 1. 开场

1. 完整读 `cairn-guide` 这个 skill 的 SKILL.md。
2. 看用户要做什么；看不出来就问用户：
   - 定义一个版本，或者把一个版本并进另一个：不归本 skill，照 cairn-guide 第 5 节「版本和发布」指的那份文档做，能写哪些文件也照那份。
   - 检查、发布（"检查 <版本>""<版本> 能发了吗""发布 <版本>"，或者只给了一个版本、没说要做什么）：`cairn version review <version>`，列出目标、怎样算达成、引用的文档和卡片，再照下面做：
     - 还有没结束的卡片：列出来，停下。做完还是推迟出去由用户定。
     - 已发布的：说明状态，停下。发布之后能补什么见 cairn-guide 第 5 节「版本和发布」。
     - 已确认的：先标记是谁在核，跳过第 2 节，从第 3 节接着做。
     - 其余先标记是谁在核，从第 2 节开始。

标记用 `cairn version reviewer <version> <who>`，动手前标，用户在 `version ls` 里看得到：你是别的会话派出来的子 agent，`<who>` 写 `subagent`，否则写 `agent`。标了之后这个版本不收卡，免得核到一半卡片变了。要往里加卡、把别的版本并进来，先 `cairn version reviewer <version> user`，再请用户挑。

## 2. 核对目标

照 cairn-guide 的 references/checking.md 做，核对记录写在版本目录的 `checks/`，用 `cairn version review <version>` 打出的路径。合并进来的版本留下的在 `from-<编号>/checks/`，不算这个版本的轮次。

- 有「怎样算达成」的逐条核。缺内容的由本会话直接补，补法照 cairn-plan 第 5 节，预期从这个版本各张卡片的讨论记录和产品层文档里找；要查的东西本身得换，先问用户。合并时由目标写成的条目（cairn-guide 的 references/merge-version.md 第 2 步，tag 是版本编号：被并入版本的目标，或这个版本原来没有怎样算达成时它自己的目标），只是一句目标、没写怎么查的，照下一条对着目标核：列出哪些卡片做了它的哪一块、哪一块没有卡片做，达没达成留给用户说，不当缺内容去补；写了怎么查的（比如和原有条目合成过的），照常核。
- 没有「怎样算达成」的，对着目标核：列出哪些卡片做了目标里的哪一块、哪一块没有卡片做。目标没写怎么查、预期什么，所以达没达成由用户说：写"留给用户"，用户说了再改成通过或没通过。
- 全部通过：写法有小毛病的条目先补好（确认之后就不能改了），再 `cairn version verify <version>`，照档位。由你跑了的，标记不动，接着过检查点（第 3 节）；要由用户跑或者先问用户的，标 `cairn version reviewer <version> user --passed`，再把命令写给用户。
- 有没通过的：先标 `cairn version reviewer <version> user --failed`，另外还有留给用户的也这样标；再摆出差在哪，加什么卡、推迟还是改目标由用户定。
- 没有没通过的，但有留给用户说的（包括对着目标核、达没达成由用户说的）：标 `cairn version reviewer <version> user`，把要用户看的、说的写清楚。
- 用户给了答复、由你接着核的，先照第 1 节标回自己。

## 3. 检查点

`cairn version gate ls <version>` 列出清单，没有检查点就跳过这一节。

- 逐项看做了没有，给依据。要去做的事（提审、更新截图）没做的，列给用户，不替用户去做。
- 勾选照 `version check` 的档位。这条命令要交互终端，agent 跑不了，能做的是改 `gates.json` 里的 `check`，所以：deny 时不改文件，把结果列给用户，由用户跑 `cairn version check <version>`；ask 时问过用户，同意了再改。直接改文件也看档位，是因为不看的话，用户在 `cairn config` 里设的就不起作用。
- 停下来等用户时换标记：还有检查点要用户去做（提审、更新截图）的，`cairn version reviewer <version> user`；要做的都做了、只差用户勾选的，`cairn version reviewer <version> user --passed`。

## 4. 发布

版本已确认、检查点都勾上之后，`cairn version release <version> -m "<notes>" [--build <build>] [--tag <tag>]`。它要交互终端，把命令写给用户，标记换成 `cairn version reviewer <version> user --passed`；第 3 节里还有检查点要用户去做的，留着那时标的 `user`。总之停下来时不留着「agent 核对中」：用户会以为还在核，这个版本也一直不收卡。

- `<notes>` 是版本说明，必填，写这一版对用户变了什么，发布后不能改。由你照目标和完成的卡片起草，填进给用户的命令里，用不用、怎么改由用户定。
- 变更记录 `release.md`（完成的卡片和 Task）发布时自动生成，不用另写。
- 发布之前版本用编号指，版本号这时才给：cairn 按版本的类型，在最近一次已发布的版本号上升一段，谁先发谁先拿号，发布前的摘要里写着。
- 项目第一次用 cairn 发布时，命令会先问起始版本号，填着算出来的号；以前已经发布过版本的，请用户改成接着原来的号，以后的版本从它往上升。
