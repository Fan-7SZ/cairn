# 用命令改字段

字段和 SKILL.md 第 3 节表里的文件是同一批，都不记 history。

| 字段 | 命令 |
|---|---|
| 卡片的 `title`、`description` | `cairn card set <card> [-n <title>] [-d <description>]` |
| Task 的 `title`、`description` | `cairn task set <task> [-n <title>] [-d <description>]` |
| 项目的 `title`、`description` | `cairn project set [-n <title>] [-d <description>]` |
| 版本的类型、`goal`、构建号、标签 | `cairn version set <version> [-t <type>] [-g <goal>] [--build <build>] [--tag <tag>]` |
| 卡片的 `materials`、`acceptance` | `cairn card material`、`cairn card acceptance` |
| Task 的 `materials`、`verification` | `cairn task material`、`cairn task verification` |
| Task 的实施文档 `implementation.md`（整份） | `cairn task impl <task> <file>`，`<file>` 写 `-` 时读标准输入 |
| Task 的核对记录 `checks/`（新写一轮） | `cairn task check <task> <file>`，`<file>` 写 `-` 时读标准输入；文件名自动取，写完打出路径，不改以前的轮次 |
| 版本的 `materials`、`criteria` | `cairn version material`、`cairn version criteria` |
| 项目的 `materials` | `cairn project material`（没有对象参数） |
| 版本的检查点清单 | `cairn version gate` |

`set` 至少给一个选项；`-d ""`、`-g ""` 清掉这个字段，`title` 和项目的 `description` 必填，不能传空。版本的类型（`-t` 写 x、y 或 z）不在 `version.json` 里，只能用 `version set -t` 改。

列表命令都是五个子命令，序号是 `ls` 打出的序号，改完打出最新的列表。`add`、`modify` 的参数有两套，资料一套，验收标准、验证方式、怎样算达成一套。

资料，以卡片的为例：

```
cairn card material ls <card>
cairn card material add <card> <source> [-d <description>] [--tag <tag>]
cairn card material modify <card> <no> [<source>] [-d <description>] [--tag <tag>]    # 至少给一样，没给的不变，-d ""、--tag "" 清掉
cairn card material rm <card> <no>
cairn card material mv <card> <no> --to <position>                      # --to 是移动后排第几
```

`<source>` 只写一个地址，引用哪一节、看什么写进 `-d`。

验收标准、验证方式、怎样算达成，以卡片的验收标准为例，没有 `-d`：

```
cairn card acceptance ls <card>
cairn card acceptance add <card> "<content>" [--tag <tag>]
cairn card acceptance modify <card> <no> ["<content>"] [--tag <tag>]    # 内容和 --tag 至少给一个，--tag "" 清掉 tag
cairn card acceptance rm <card> <no>
cairn card acceptance mv <card> <no> --to <position>                    # --to 是移动后排第几
```

`version gate` 也是这五个，必须带版本编号，没有 `--tag`：`add <version> "<checkpoint>" [--at <position>]`、`modify <version> <no> "<checkpoint>"`（名称必填）、`rm`、`mv`、`ls` 和上面一样。

卡片、Task 已结束后，这些命令只留 `material add`，见 SKILL.md 第 6.1 节「卡片结束之后」；封存的卡片和 Task 拒绝这些命令（`ls` 能看）。已确认的版本改 `goal`、`criteria` 先 `cairn version unverify <version>`，见 SKILL.md 第 5 节「按阶段做事」里的「版本和发布」；已发布的版本拒绝类型、`goal`、`criteria`、检查点，`--build`、`--tag` 和 `version material` 照常能用。
