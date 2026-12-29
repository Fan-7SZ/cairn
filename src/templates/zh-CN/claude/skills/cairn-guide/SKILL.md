---
name: cairn-guide
description: 当前目录或它的上级里有 .cairn/ 时（在附属 worktree 里看主工作区），或用户提到 cairn、卡片（C 加数字）、Task（T 加数字）、版本编号（V 加数字）、版本号，或者要定义版本（"定义 <版本>""给新版本定目标"）、合并版本（"把 <版本> 并进 <版本>"）时加载。说明 agent 怎么配合 cairn：先用哪些命令看清现状；哪些命令 agent 能跑（以 cairn config ls 的档位为准）；内容写进哪个 JSON 或 md；卡片在什么状态归哪个 skill；各阶段用哪个 skill、推进状态的命令，登记、推迟废弃删除、撤销改动、版本的定义、合并和发布，依赖关联执行什么命令；遇到情况怎么处理（卡片结束之后、和已定结论冲突、发现超出本卡的问题、在 worktree 里）；讨论记录格式和讨论规矩。
---

# cairn：agent 怎么配合

cairn 管的是"做什么、做到哪"：卡片、Task、版本的状态在 `.cairn/cairn.db`，内容在各自目录的 JSON 和 md 里。规则以项目的 spec 为准，这里只写 agent 要照着做的部分。

本 skill 是几个 cairn skill 共用的部分：命令怎么写、内容写进哪个文件、哪些命令能跑（档位），以及各阶段都会遇到的情况怎么处理。梳理、探索、技术讨论、实现、核对、检查版本各有自己的 skill，只写本阶段特有的流程；卡片在什么状态该用哪个，看第 4 节「卡片在什么状态归哪个 skill」。定义版本、合并版本没有单独的 skill，做法在第 5 节「版本和发布」指的两份文档里。

## 0. 四条红线

1. **状态只能用 cairn 命令改。** 不碰 `.cairn/cairn.db`；JSON 里也没有状态字段，不要自己加。状态的每次改动都有规则（谁能改、要满足什么条件、要写原因），只有命令会检查这些。
2. **目录以 cairn 打出的路径为准。** `card show`、`task show`、`version show` 最后一行是这个对象 JSON 的绝对路径，`box add`、`task add`、`version new` 也会打出来。它所在的目录就是对象的目录，不按编号自己拼路径。
3. **能跑哪些命令以 `cairn config ls` 为准。** 每条改动命令有一个档位（allow / ask / deny），用户用 `cairn config` 改。开场跑一次 `cairn config ls`，照档位做：

| 档位 | 怎么做 |
|---|---|
| allow | 照跑。要用户定的去处，用户的话定了就不再问一次，怎样算定了见表下 |
| ask | 用户在聊天里点名了这个操作和对象才直接跑：说了命令（`card drop C12`）或操作名（"废弃 C12"）。只说结果或理由（"C12 不做了"）不算：说出要跑的命令，先问，同意一次跑一次 |
| deny | 不跑，把命令写给用户，由用户执行 |

ask 档放的是用户要自己把关的命令，而用户的一句话常对应好几条命令（版本内的卡说"不做了"，可以是推迟，也可以是废弃），所以点名了才算。

allow 档不另问：要是也先问一次，allow 就和 ask 没有区别了。用户的话定了去处，指用户说出了要做的事，而它只对得上一个去处：技术讨论中用户说"这个和本卡无关，先记一张卡"，就是定了 `box add`。

不在列表里的只读命令（`ls`、`show`）随便跑。另外固定不跑的：`cairn init`（要在交互终端里回答问题）、`cairn config`（不带子命令，用户给 agent 定档位用）。cairn 认出 agent 时会拒绝 deny 档的命令，但也有认不出来的情况，所以照档位守住是你的事。

4. **写了相关文档就登记。** cairn 不读、但和项目有关的文档（讨论记录、原型、复现步骤、调研结论……），写完当场登记，不然下一个 session 找不到：

| 跟谁有关 | 放哪 | 登记到 |
|---|---|---|
| 项目（产品层） | 随意 | `project.json` 的 `materials`，或 `cairn project material add <source> [-d <description>] [--tag <tag>]` |
| 一张卡片 | 卡片目录 | `card.json` 的 `materials`，或 `cairn card material add <card> <source> [-d <description>] [--tag <tag>]` |
| 一个 Task | Task 目录 | `task.json` 的 `materials`，或 `cairn task material add <task> <source> [-d <description>] [--tag <tag>]`（交接单、实施文档和核对记录不用登记，`task show` 自己会列；卡片、版本的核对记录也一样） |
| 一个版本 | 版本目录 | `version.json` 的 `materials`，或 `cairn version material add <version> <source> [-d <description>] [--tag <tag>]`（已发布的版本也能补） |

来源只写一个地址，引用哪一节、看什么写进描述。本地文件写绝对路径：`card show`、`task show`、`version show` 给出的目录拼上文件名。已经有的、不在这个目录里的文档，直接登记它原来的位置，不用搬过来。cairn 存什么显示什么，不换算路径，也不检查文件在不在。

登记的是卡片结束后还有人要读的文档。cairn 以文档和功能描述驱动，不是事事留档：为了把活干完临时做出来的东西是过渡性产物，比如改前的代码副本、比对和造数据的脚本、抓下来的输出和屏幕，不登记。它们放在哪、比出了什么，写进实施文档；核对时跑的，写进核对记录。后面的会话还要用的放本卡目录，只在一个会话里用的放临时目录。卡片结束（完成或废弃）时，把本卡目录里的过渡性产物列给用户，问过再删：`.cairn/` 不进 git，删了找不回。删了哪些，在 `讨论.md` 末尾带日期写一行：实施文档里还写着它们的路径，靠这一行知道去哪了。

## 1. 命令格式

命令格式和 `cairn <命令> --help` 一致，以 help 为准。

| 占位 | 填什么 |
|---|---|
| `<card>` | 卡片编号，C 加数字 |
| `<task>` | Task 编号，T 加数字 |
| `<id>` | 卡片或 Task 编号，能填哪几种看 `--help` 的参数说明 |
| `<version>` | 版本编号，`V` 加数字；已发布的版本也可以写版本号，`X.Y.Z` 三段数字 |
| `<epic>` | 分组名称或 E 加数字 |

编号大小写都认。

## 2. 先看清现状

开始任何工作前，先看，不凭记忆：进度都记在卡片、Task、版本里，不在旧对话里。

| 想知道 | 命令 |
|---|---|
| 收件箱里有什么 | `cairn box ls` |
| 待办池里有什么、每张卡在什么状态 | `cairn pool ls`（`-a` 含已结束的，`-s <state>`、`-t <type>`、`-e <epic>`、`-i <version>` 筛选） |
| 哪些 Task 在做、能接哪个 | `cairn task ls`（`-i <version>` 只看一个版本） |
| 一张卡的全部：materials、验收标准、Task、依赖、状态历史（history） | `cairn card show <card>` |
| 一个 Task 的交接单、实施文档、materials、依赖 | `cairn task show <task>` |
| 版本 | `cairn version ls`、`cairn version show <version>` |
| 项目描述和产品层文档 | `cairn project show` |
| 每条改动命令现在的档位 | `cairn config ls`（见第 0 节「四条红线」） |

## 3. 内容写在哪

状态之外的东西都在文件里，有两种入口，都可以：直接改下面表里的文件，或者用 `set` 和列表命令（用命令改时读 [references/edit-commands.md](references/edit-commands.md)）。在附属 worktree 里只用命令，见第 6.4 节「在 worktree 里」。格式不对时 cairn 会拒绝执行，并指出是哪个字段、第几项。直接改完 `card.json`、`task.json`、`version.json`、`gates.json`，跑 `cairn lint <ids...>` 检查，可以一次给多个编号。直接改文件和用命令改守同一套规矩：卡片、Task 已结束或封存（上锁）之后能改什么，照第 6.1 节「卡片结束之后」；版本已确认、已发布之后，照第 5 节「按阶段做事」里的「版本和发布」。

| 文件 | 字段 | 说明 |
|---|---|---|
| `cards/<C>/card.json` | `title`、`description`、`materials`、`acceptance` | `materials` 和卡片有关的文档：复现步骤、原型链接、梳理记录、Spike 要回答的问题，来源写文件的绝对路径或链接。`acceptance` 验收标准，确认的依据，每项一句话或一份文件的绝对路径 |
| `cards/<C>/tasks/<T>/task.json` | `title`、`description`、`materials`、`verification` | `materials` 和这个 Task 有关的文档。`verification` 验证方式，验证时要做的事，每项一句话或一份文件的绝对路径 |
| `cards/<C>/tasks/<T>/handoff.md` | | 交接单，`task add` 时按模板建好：范围、做什么、验证方式、约束与坑 |
| `cards/<C>/tasks/<T>/implementation.md` | | 实施文档，实施方写完代码之后写；或用 `cairn task impl <task> <file>` 整份写入；`task done` 要求它存在 |
| `versions/<编号>/version.json` | `goal`、`criteria`、`materials` | `goal` 目标。`criteria` 怎样算达成，是一个列表，每项一句话或一份文件的绝对路径。`materials` 引用的文档（"做什么、不做什么"放这里引入） |
| `versions/<编号>/gates.json` | `gates` | 检查点清单：`{"item": "手动回归", "check": false}`。清单的增删移改名用 `version gate` 或直接改；勾选用 `version check`（要交互终端），直接改 `check` 也照 `version check` 的档位（cairn-version-check 第 3 节）；版本发布后不再改，见第 5 节「按阶段做事」里的「版本和发布」 |
| 卡片、Task、版本目录下的 `checks/<日期>-round-<轮次>.md` | | 核对记录，每核一轮写一个文件，由核的一方写（cairn-verify、cairn-version-check），写法见 [references/checking.md](references/checking.md) 第 3 节；Task 的也可以用 `cairn task check <task> <file>` 写入。不强制要有，有了 `card show`、`task show`、`version show` 单独一段列出来 |
| `.cairn/project.json` | `title`、`description`、`materials` | 项目描述和产品层文档。`id` 不要动 |
| `.cairn/gate-template.json` | `global` | 全局检查点模板，只影响以后新建的版本 |

- `materials` 的每一项是一个对象：`{"source": "<来源>", "description": "<描述>", "tag": "<tag>"}`，只有 `source` 必填，没有的键不写，显示成 `[tag] 来源 描述`。`source` 只写一个地址，本地文件写绝对路径，网址照原样写；引用哪一节、看什么写进 `description`，不接在地址后面；要分类时写 `tag`。cairn 原样存、原样显示，不判断是网址还是路径。
- `acceptance`、`verification`、`criteria` 的每一项：直接写字符串；要分类时写 `{"tag": "<tag>", "text": "<内容>"}`，显示成 `[tag] 内容`。
- `acceptance`、`verification`、`criteria` 的条目是文件或链接的，打开读，里面的每一条都算一条。要写这三样（梳理写验收标准、技术讨论写验证方式和交接单、给版本写怎样算达成）之前，先读 [references/acceptance.md](references/acceptance.md)。
- 讨论记录统一写在卡片目录的 `讨论.md`，登记到 `card.json` 的 `materials`（格式见第 7 节「讨论」）；其他长内容也写成 md 放进卡片目录，再登记到 `materials`，来源写绝对路径。

## 4. 卡片在什么状态归哪个 skill

| 卡片状态 | 交付类（Story、Bug、技术债） | Spike |
|---|---|---|
| 收件箱 | cairn-refine：按档位 `cairn box accept <cards...>` 接收进待办池（类型没填先问用户），再照待办池那一行做 | cairn-spike：按档位 `cairn box accept <cards...>` 接收进待办池，再照待办池那一行做 |
| 待办池 | cairn-refine：`cairn card refine <card>` 开始梳理 | cairn-spike：停下，说明在等用户 `cairn card pick <card>`（挑选时绑定版本或产品层） |
| 梳理中 | cairn-refine | — |
| 可以开工 | 停下，说明在等用户 `cairn card pick <card>` 挑进版本 | — |
| 探索中 | — | cairn-spike |
| 技术讨论、开发中 | cairn-plan；开发中、几张卡一起派的用 cairn-dispatch | — |
| 确认中 | cairn-verify | — |
| 完成、废弃 | 停下，说明状态，按第 6.1 节「卡片结束之后」 | 同左 |

"—"是这类卡没有的状态。实现一个 Task 用 cairn-implement，卡片要在开发中。打开的卡不归当前 skill 管时：停下，说明卡片状态，提示该用哪个（`/cairn-refine <card>`、`/cairn-spike <card>`、`/cairn-plan <card>`、`/cairn-dispatch <cards...>`、`/cairn-implement <task>`、`/cairn-verify <card>`），不替用户切过去。

卡片列在 `.cairn/dispatch.md`（和 `cards/` 同级）里的，正在跨卡派，开发中归 `cairn-dispatch` 的主会话管：别的 skill 里写由 `cairn-plan` 会话或讨论会话做的派工、补条目、合回、加修复 Task，都由它做。做法不变，还是照 cairn-plan 写的。没有这个文件，或者没列这张卡，归 `cairn-plan`。

### 讨论类 skill 共同的开场

cairn-refine、cairn-spike、cairn-plan 开场都按这几步，各自多出来的步骤写在自己的 skill 里：

1. 当前目录在附属 worktree 里 → 停下，请用户到主工作区开会话接着讨论：讨论要写的 `讨论.md`、交接单没有命令可写，照第 6.4 节「在 worktree 里」不直接改 `.cairn/` 下的文件。
2. 用户指定了卡片 → `cairn card show <card>`，读它的讨论记录和 `materials` 里相关的文档，向用户一句话复述：卡片在什么状态、上次聊到哪、接下来要定什么。
3. 按上表核对卡片状态，不归当前 skill 管就照上一段停下。
4. 卡片在待办池、梳理中、探索中时，先查重复：`cairn box ls`、`cairn pool ls`，看有没有和这张卡重复的卡，作为讨论的上下文。有重复就提出来，梳理中作为一道提问（第 7 节「讨论」的提问方法）；没有重复不用提。`讨论.md` 里已经有结论的不再问。
5. 用户说的是一个新想法 → `cairn box add` 记进收件箱（带类型），告诉用户编号；要不要现在就讨论由用户定。
6. 判断不了是哪张 → `cairn pool ls` 列出来让用户选（cairn-spike 里用 `cairn pool ls -t spike`），不猜。

### 讨论类 skill 共同的红线

cairn-refine、cairn-spike、cairn-plan 的红线只写各自不改什么、能写什么，下面几条三个都一样：

- 一个讨论对应一张卡片。讨论的进度全在卡片里（`card.json`、讨论记录），不靠旧对话，换一个会话也能接着讨论。例外：cairn-dispatch 把几张卡放在一起谈，结论写进各自的卡。
- 阶段 skill 写的"可以写的"都指本卡的文件，只有一处例外：照第 6.2 节「和已定结论冲突」，可以往别的卡的 `讨论.md`「待定」追加一条；别的卡的其他文件不动。
- 只读命令随便跑。会改状态的 cairn 命令，照阶段 skill 各步写到的跑，写了要用户认可的先问；都按第 0 节「四条红线」的档位，deny 的不跑。
- 派出的子 agent 守派它的那个 skill 的红线；阶段 skill 对派出的子 agent 另有写法的，照阶段 skill。

## 5. 按阶段做事

### 登记

登记时带上类型（`<type>` 是 story、bug、debt 或 spike）：

```
cairn box add "<title>" -t <type> [-e <epic>] [-d <description>] [-b <id>] [-l <id>]
```

标题以 `-` 开头时，在标题前加 `--`，不然会被当成选项；`--` 后面的都当成内容，所以选项写在它前面，例：`cairn box add -t bug -- "--host 参数无效"`。

不用 `pool add`：新卡都进收件箱，由用户过目后再进待办池，拆 Epic 的产出也一样。收件箱放的是用户还没判断过的东西，这样待办池里的卡不会只是跟着 agent 走进来的。什么时候登记，按第 6.3 节「发现超出本卡的问题」。

### 梳理、探索、技术讨论、实现、验证、确认

这几个阶段的流程只写在各自的 skill 里，这里只列用哪个 skill 和推进状态的命令。`card pick`、`card done` 按第 0 节「四条红线」的档位做（默认 deny）。

| 阶段 | skill | 推进状态的命令 |
|---|---|---|
| 梳理 | `/cairn-refine <card>` | `cairn card refine <card>` 待办池进梳理中；用户认可收敛后 `cairn card ready <card>` 进可以开工，之后等用户 `cairn card pick <card> -i <version>` 挑进版本 |
| 探索 | `/cairn-spike <card>` | 用户 `cairn card pick <card>`（`-i <version>` 或 `--product`）进探索中；完成时 `cairn card done <card> -m <conclusion>` |
| 技术讨论 | `/cairn-plan <card>` | 挑进版本后就在技术讨论；Task 和交接单都写好后 `cairn card dev <card>` 进开发中 |
| 跨卡派工 | `/cairn-dispatch <cards...>` | 不推进卡片的状态；Task 的状态照「实现」「验证」两行 |
| 实现 | `/cairn-implement <task>` | `cairn task start <task>` → `cairn task assign <task> <who>` → 写完代码、写好实施文档 → `cairn task verify <task>`，就算交出去；方案不做了 `cairn task drop <task> -m <reason>` |
| 验证 | `/cairn-verify <task>` | 通过 `cairn task done <task> -m <conclusion>`，没通过 `cairn task back <task> -m <reason> --to doing`；在 worktree 里做的，通过之后停在验证中，合回主工作区、重跑之后由讨论会话 `task done`（cairn-plan 第 4 节） |
| 确认 | `/cairn-verify <card>` | 最后一个 Task 结束时 cairn 会提醒可以确认，进不进由用户定，同意后 `cairn card validate <card>`；用户判定完成 `cairn card done <card> -m <conclusion>`；没通过按用户的判断 `cairn card back <card> -m <reason> --to <state>`（`<state>` 是 developing 或 discussing），要重新梳理的先 `cairn card delay <card> -m <reason>`，再 `cairn card back <card> -m <reason> --to refining` |

### 推迟、废弃、删除

- 推迟（`cairn card delay <card> -m <reason>`）：Task 和代码照原样留着，不用先撤、不用先退回待开始；cairn 给卡片下没废弃的 Task 打上随卡片推迟，卡片挑回版本时换成待审查，由技术讨论逐个判断（cairn-plan 第 2 节）。已经提交的代码会跟着下一次发布出去，不用处理，也不用问用户：版本做了什么看卡片记录。
- 版本内的卡退回梳理中，就是先推迟、再 `cairn card back <card> -m <reason> --to refining`。用户点名"退回梳理中"，这两条都算点名了，直接跑，不再单独问；被推翻的做法写进 `讨论.md`「排除的方案」。
- 废弃（`cairn card drop <card> -m <reason>`，重复时 `--dup <card>`）要求卡片下没废弃的 Task 都在待开始。动过代码的 Task 照下面「撤销改动」先撤掉改动、退回待开始。废弃之后，本卡目录里有过渡性产物的，照第 0 节「四条红线」第 4 条列给用户，问过再删。
- 卡片不在开发中时，`cairn task start`、`task verify`、`task done` 都会被拒：推迟、退回留下的 Task 推不动，等技术讨论判断完、`card dev` 之后才接着做。往回走的 `task back`、`task drop`、`task rm` 照常能用。
- 推迟、退回前，卡片下有实现中、验证中的 Task，先提醒用户停掉它还开着的实现会话：推迟、退回之后，那边做完了也验证不了、完成不了。提醒完照常推迟、退回，不等回话：那边没停也坏不了事，cairn 会拒掉它的验证、完成。要撤一个实现中、验证中的 Task 的代码前（废弃卡片、判断重做或不要时）也要提醒，但等用户说停了再撤：那边还开着，就成了一边撤一边改。
- 删除（`cairn card rm`）只限收件箱里的卡；待开始的 Task 用 `cairn task rm`。
- 这些都是取舍，按用户的决定执行，不自己判断"不值得做"。

### 撤销改动

要把动过代码的 Task 的改动撤掉、代码恢复原样的，只有三种场合：废弃卡片前；技术讨论判断某个待审查的 Task 重做或不要时；实现中用户决定某个 Task 的方案不做了。

推迟、退回技术讨论或梳理中都不撤：Task 照原样留着，带着标记等技术讨论判断。Task 是进度的一部分，推迟、退回不等于以后要重写。退回开发中修 bug 也不撤，加修复 Task（第 6.1 节「卡片结束之后」）。

- 要撤代码，先问用户：由 agent 撤，还是用户自己撤。
- 顺序：撤代码 → 改 Task 状态 → 改卡片（废弃卡片，或判断完之后 `card dev`）。这样卡片往下走的时候，手里没有收拾到一半的 Task 和代码。

碰到这三种场合，先读 [references/revert.md](references/revert.md)：按 Task 状态怎么改、由谁动手、原因怎么写、结果后面的提醒怎么看都在里面。

### 版本和发布

- 定义版本（新建一个版本，或者给已有的定目标、怎样算达成、做什么不做什么）：先读 [references/define-version.md](references/define-version.md)，照它做。
- 把一个版本并进另一个：先读 [references/merge-version.md](references/merge-version.md)，照它做。先并内容，再跑 `version merge`。
- 版本里的卡片都结束之后的检查、确认达成、勾检查点、发布，用 `cairn-version-check`。检查由用户发起：卡片都结束了不等于版本做完，用户可能还要加卡，所以不主动去核，也不提醒用户去核。检查点的清单用 `cairn version gate` 维护。
- 已确认之后，要再往这个版本加卡、把别的版本并进来、改目标或怎样算达成（直接改 `version.json` 也算），或者用 `version edit`，都先 `cairn version unverify <version>` 撤掉确认再做：确认认可的是这批卡片达成了这个目标，卡片或目标变了要重新认可。检查点、materials、构建号、标签照旧能改。
- 版本正由 agent、子 agent 核着时不收卡，`card pick`、`version merge` 会拒绝。要加卡先 `cairn version reviewer <version> user`；用户让加卡时，先说清前面核的要重来。
- 发布之后只能补构建号、标签（`cairn version set <version> --build <build> --tag <tag>`）和 materials（`cairn version material add <version> <source> [-d <description>] [--tag <tag>]`，`modify`、`rm`、`mv` 改、删、换位置）。直接改文件也一样：`version.json` 只动 materials、构建号、标签，`gates.json`、`release.md` 不动，`checks/` 不加也不改。

### 依赖、关联、分组

```
cairn card block <card> --by <id>      cairn card unblock <card> --by <id>
cairn card link <card> <id>            cairn card unlink <card> <id>
cairn task block <task> --by <id>      cairn task link <task> <id>
cairn epic attach <epic> <cards...>    cairn epic detach <epic> <cards...>
```

依赖只挡 `card dev` 和 `task start`（挡路者没结束时拒绝），退回、废弃、删除都照做；关联只用于显示、不参与规则。所以两样都不受状态限制，已结束、已封存的卡片和 Task 也能加、能删。

## 6. 遇到情况怎么处理

下面四种情况每个阶段都可能碰到，规则只写在这里，阶段 skill 引过来。

### 6.1 卡片结束之后

卡片结束（完成或废弃）后，卡片和下面 Task 的状态都不再变，也不再加 Task。要做新的工作就开新卡关联它：`cairn box add "<title>" -t <type> -d <description> -l <card>`，描述开头写推翻或补的是哪条；版本已经发布的，新卡由用户挑进以后的版本。别的卡指向旧卡不算改它：新卡 `-l`、`-b` 它，废弃时 `--dup` 它，都照常能做。

已结束之后能改什么，用命令改和直接改文件守同一套规矩：

- 卡片已结束：标题、描述、验收标准不改；materials 只加新条目，已登记的不改、不删，因为验收文档也登记在 materials 里，改得了它就绕过了"验收标准不改"。直接改文件时，`card.json` 只加 materials；`讨论.md` 只往后加带日期的记录；`checks/` 不加也不改；卡片目录里已登记的文档（验收文档等）不动，新文档放进卡片目录再登记。
- Task 已结束：标题、描述、验证方式不改，materials 只加新条目；`task.json` 只加 materials，交接单、实施文档不动，`checks/` 不加也不改。描述和实际做的不一致，写在实施文档「与交接单的偏差」里，完成后不回头改描述：描述和交接单记的是当初打算做什么，实施文档记的是实际做了什么，以实施文档为准。
- 封存（上锁）：版本发布后（绑定产品层的 Spike 是完成或废弃时），卡片连同它的 Task 封存，再收一层：materials、`讨论.md` 也不动，只剩依赖、关联、分组能改。

卡片没结束时（包括确认没通过、退回开发中）：完成的 Task 要修，加修复 Task，不把完成的 Task 退回去；撤销或重做时先把改动整个撤掉，Task 才退回待开始，做法见第 5 节「按阶段做事」里的「撤销改动」。

原因：卡片是最后定案的单位，Task 跟着卡片定下来，定下来之后再改，等于改写已经验过的东西。用命令改时 cairn 会拒绝越界的改动，直接改文件它管不到，要自己守住。

### 6.2 和已定结论冲突

用户已经定了的结论（讨论记录里写下的），不用通用最佳实践悄悄推翻。觉得它有问题时，先读定下结论那张卡的 `讨论.md`，连同「排除的方案」；读完还要提，就明说"这和 <卡片> 定的 X 冲突，建议重议"，由用户定。

要重议时：那张卡没结束，就在那张卡里议，本卡定的在本卡议，别的卡定的记进那张卡 `讨论.md` 的「待定」，等它的会话来议（一个讨论对应一张卡片，见第 4 节「卡片在什么状态归哪个 skill」）；那张卡已结束，按第 6.1 节「卡片结束之后」开新卡关联它。

### 6.3 发现超出本卡的问题

讨论或实现中冒出来、超出这张卡现有范围的问题，按"发现"那一列从上往下按第一行对上的处理：条件具体的行排在前面，对上了就不往下看。再看自己所在阶段那一列。表里的「用户确认后」指去处由用户定：用户的话定没定、还要不要问，照第 0 节「四条红线」的档位；没定才把去处摆给用户。"记进「待定」"指记进本卡 `讨论.md` 的「待定」。"记遗留"指只记进实施文档「遗留问题与新发现」，不 `box add`，最后回复里提；讨论方读到后按"技术讨论、开发中、确认中"那一列处理。实施方不自己登记，是因为很多遗留不该变成新卡，同方向的还能交回同一个实现会话返工。第一行的小偏差怎么认，读 [references/small-deviation.md](references/small-deviation.md)。

| 发现 | 梳理中 | 探索中 | 技术讨论、开发中、确认中 | 实现中 |
|---|---|---|---|---|
| 小偏差 | 不会出现（梳理不改代码） | 不会出现 | 技术讨论、开发中：直接加修复 Task、写交接单，不按轮追问、不补验收标准、不等用户确认；回复里列出加了哪些。确认中：不算没通过，列给用户，修不修由用户定：修就把对照中找到的一次列全，退回开发中一次加齐修复 Task；不修就照常判定，留下的写进完成结论。原因：一处退一次，修完重核又会挑出新的，确认收不了尾 | 直接改，记进实施文档「与交接单的偏差」，注明"小偏差，已直接修" |
| 产品层没有它的设计（产品层里没有这块的核心流程、主要界面，要先探索才能定） | 拆一个 Spike 进收件箱，`cairn card block <card> --by <id>` 挡住本卡 | 不会出现（Spike 就是来定设计的） | 用户确认后 `cairn box add "<title>" -t spike`。技术讨论时 `cairn card block <card> --by <id>` 挡住相关的卡；开发中、确认中卡片已经开工，改用 `cairn task block <task> --by <id>` 挡住本卡还没开工、受影响的 Task，已经开工的挡不住，告诉用户，怎么等由用户定（依赖只挡开工，见第 5 节「按阶段做事」里的「依赖、关联、分组」） | 记遗留 |
| 验收标准、验证方式缺内容（没写怎么查、预期什么），要查的东西没变 | 本来就在梳理，直接补 | 不会出现 | 不问用户。缺怎么跑的交回实施方补，其余由 cairn-plan 直接补上，见 cairn-plan 第 5 节 | 缺怎么跑的（函数名、命令、造数据的办法），写进实施文档「怎么跑」；缺预期的，记遗留 |
| 验收标准写法不对、用意没变（这条要查的东西没变，只是写法里有事实写错、漏看了） | 本来就在梳理，直接改 | 不会出现 | 用户确认后原地改这条验收标准；还没结束的 Task 引用了它的，验证方式和交接单跟着改；`讨论.md` 记下改前、改后和原因。不撤代码、不退回梳理中：用意没变，重新梳理出来还是同一条 | 记遗留 |
| 设计或验收标准有问题（产品层里有这块，但已经定的设计或验收标准本身要改） | 本来就在梳理，直接改 | 不会出现 | 用户确认后先 `cairn card delay <card> -m <reason>`，再 `cairn card back <card> -m <reason> --to refining`。旧 Task 和代码照原样留着，带着随卡片推迟，留给挑回版本后的技术讨论判断（第 5 节「推迟、废弃、删除」） | 记遗留 |
| 实现方式整体不对 | 不会出现 | 不会出现 | 用户确认后 `cairn card back <card> -m <reason> --to discussing`。旧 Task 和代码照原样留着，cairn 给没废弃的 Task 带上待审查，由技术讨论逐个判断（cairn-plan 第 2 节） | 记遗留 |
| 和本卡同方向（产品层已有设计、只是验收标准没写到，或者同一方向的新工作）；梳理中还有"卡片太大" | 出一道「改范围」的题：并进本卡、拆出去、另记进收件箱，用户定 | 并进探索；要拆的，完成时拆卡 | 用户确认后加 Task（开发中叫修复 Task），`card.json` 验收标准补一条 | 本 Task 正在改的文件或页面里的：问用户要不要在本 Task 里一起改，同意就改、记进「与交接单的偏差」，不同意或问不了用户（子 agent）就记遗留；别处的：记遗留 |
| 挡路，只是"怎么做" | 不会出现（梳理只定做什么） | 不会出现 | 用户确认后加修复 Task | 记遗留 |
| 挡路，并且改变产品行为 | 就是"做什么"的问题，按"和本卡同方向"那一行出「改范围」的题 | 不会出现 | 用户确认后 `cairn box add "<title>" -t story` 进收件箱，照常梳理；挑不挑进当前版本、加不加依赖由用户定 | 记遗留 |
| 和本卡无关 | 记进「待定」，回复里一句话带过；用户说要登记才 `cairn box add`，用 `-l` 关联到发现它的卡片或 Task | 同左 | 同左 | 记遗留 |

cairn 只在技术讨论、开发中加 Task：确认中要加修复 Task，先按用户的决定 `cairn card back <card> -m <reason> --to developing`。

### 6.4 在 worktree 里

当前目录在附属 worktree 里时（`git worktree add` 开出来的文件夹，宿主开的 worktree 也是）：

- cairn 命令照常跑：会换到主工作区去找 `.cairn/`，打出的路径都在主工作区，照常读。
- 写 cairn 的内容只用命令，不直接改主工作区 `.cairn/` 下的文件，也不用 `cp`、重定向绕过去：宿主可能不让 worktree 里的会话写外面的文件。Claude Code 隔离在 worktree 里的会话和子 agent（桌面 app 开在 worktree 里的会话也是），用 Edit、Write 改主工作区的文件会被拦下。被拦下时，宿主的提示可能叫你改 worktree 里的副本：`.cairn/` 下的文件别照做，worktree 里没有 `.cairn/`，写在那里的会被 git 忽略，cairn 也读不到。字段用 `set` 和列表命令（第 3 节），实施文档用 `cairn task impl <task> <file>`，核对记录用 `cairn task check <task> <file>`（每跑一次写成新的一轮），`<file>` 写 `-` 时读标准输入。Claude Code 隔离的 worktree 里，组合太复杂的命令（管道、`tee`、重定向、几条连在一起）会被拒，提示 too complex to verify that it stays inside the worktree：cairn 命令一条一条跑，`task impl`、`task check` 加 heredoc 单独写成一条。过渡性产物（第 0 节「四条红线」第 4 条）只放临时目录，不放本卡目录；后面的会话还要用的，在实施文档里写清怎么重新做出来。
- 讨论类会话（梳理、探索、技术讨论）要写的 `讨论.md`、交接单没有命令可写：开场就停下，见第 4 节「讨论类 skill 共同的开场」。
- 在 worktree 里实现一个 Task 见 cairn-implement；核一个在 worktree 里做的 Task 见 cairn-verify；把 Task 派进 worktree、合回、清理见 cairn-plan。cairn 只定这些在什么时候做、由谁做；从哪个提交切、提交不提交、用什么方式合、冲突怎么解、怎么清理，照宿主和项目自己的做法。

## 7. 讨论

梳理、探索、技术讨论都按这一节记录和对话（cairn-refine、cairn-spike、cairn-plan 开场都会加载本 skill）。

### 提问方法

梳理、技术讨论按轮提问；探索先自由对话，要改产品层时才按轮提问（见 cairn-spike 第 2 节「探索」）。第一轮出题前先读 [references/grilling.md](references/grilling.md)（路径相对本 skill 的目录），方法和每轮的格式只写在那里；记不清格式时重读。

### 讨论记录

每张卡片一个讨论记录：`cards/<C>/讨论.md`（目录用 `card show` 给的路径）。第一次写时建文件，并登记到 `card.json` 的 `materials`：`{"source": "<卡片目录的绝对路径>/讨论.md"}`。

结构：

```markdown
# <C> <标题>
建讨论记录时的卡片标题，卡片改名不用改
## 现状
开始讨论时的情况：来源，这一块在产品层和代码里是什么样、以前改过什么，开头写日期。之后不回头改，后来的变化带日期写进后面的节
## 做什么
## 排除的方案
每条：方案 + 为什么不做
## 技术讨论
怎么实现、拆成哪些 Task、为什么这样拆
## 待定
还没定的问题
```

讨论记录是按时间往后写的纪要，以前的结论不删，新的带日期加上去，它记的是这张卡当时的时间线。不写卡片现在在什么状态，以 `card show` 为准：状态可能是用户在终端里改的，agent 不一定知道。状态变化和跑过的命令不单独记：状态历史 `card show` 会列出来，拆出的卡片、关联、materials 在卡片上看得到。讨论里用得到的结果写在当时那一节里，连同原因，比如"做法要换，退回技术讨论"。旧的讨论记录里有「记录」一节的，留着不动，不再往里加。

讨论状态随时落盘：用户离开、换话题、会话可能结束之前，先把结论和待定问题写进去，下一个会话只能从这里接着讨论。

### 讨论规矩

- 以项目现状作论据时，给得出代码锚点（file:line）；给不出就先读代码再说。不拿"一般项目的惯例"当项目事实。主张两个同类的东西分开处理（一个放开、一个照旧）时，理由要在讨论的那个状态下核过：在别的状态下成立的不算，比如"依赖参与规则"对没结束的对象成立，对已结束的就不成立。
- 方案要拒绝或去掉一个现在能用的操作（命令、接口、页面入口）之前，先搜代码、文档和 skill 里哪些流程在用它，会走不通的列进题里，由用户定：不然挡住之后，别处写着的流程就走成了死路。只在某些情况下拒绝也算，比如对已结束的卡片、Task 拒绝某条命令。题里写上搜的命令和结果，没搜到也写：只说一句"查过"，用户看不出搜了什么。
- 觉得用户已经定了的结论有问题，按第 6.2 节「和已定结论冲突」。
- 对用户的方案给真实评估：风险、代价、更好的替代，不顺着说。
- 按轮提问时，「现状」或卡片描述里写明还没定的项，各出一道题，不放进别的题的推荐答案里：用户审的是题，推荐答案里列着的一项会跟着一句"同意"一起通过。
- 给用户的解释先给结论，说人话。讨论记录可以写得密，回复不可以。
- 讨论中冒出来、超出这张卡现有范围的问题，按第 6.3 节「发现超出本卡的问题」。
- 查事实之前，先说得出是为了回答哪道题，或交接单的哪一条，说不出就不查。查的范围是那道题涉及的文件和页面；顺带看到的按第 6.3 节「发现超出本卡的问题」处理，不为找更多同类问题扩大范围：一扫总能找到东西，越扫拆出的新卡越多。用户要求才扫。

## 8. 出错时

- 第一行是哪一步不行，下面逐条列原因。按原因处理，不要绕过，更不要改库。
- `... 要在交互终端里执行`：这条命令要提问，把命令交给用户执行。
- `不允许 agent 执行: <命令>, 提醒用户执行`：这条命令是 deny 档，把命令写给用户执行。
- `agent 不能执行, 提醒用户执行`：`cairn config` 只有用户能跑，把命令写给用户执行。
- `没有终端时 ...`：参数没给全，补上参数（比如 `card pick` 的 `-i`）。命令本身是不是你该执行的，先看第 0 节「四条红线」。
