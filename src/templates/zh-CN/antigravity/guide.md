<!-- cairn:start -->
## cairn

本项目用 cairn 管理卡片、Task 和版本，数据在 `.cairn/`。状态只通过 cairn 命令改，不直接动 `.cairn/cairn.db`；`.cairn/` 里的 JSON 和 md 可以直接改。

涉及卡片（C 加数字）、Task（T 加数字）、版本编号（V 加数字）、版本号，或者要定义、合并版本时，先完整读 `cairn-guide` 这个 skill 的 SKILL.md：命令、文件格式、各阶段做什么、agent 能执行哪些命令都在里面。

- `/cairn-refine <card>`：梳理一张卡片
- `/cairn-spike <card>`：探索一个 Spike
- `/cairn-plan <card>`：拆 Task、写交接单、开发中派验证、加修复 Task
- `/cairn-dispatch <cards...>`：几张拆好 Task 的卡放在一起，排先后、派实现、合回
- `/cairn-implement <task>`：实现一个 Task
- `/cairn-verify <id>`：核一个做完的 Task（T 加数字），或者确认一张卡片（C 加数字）
- `/cairn-version-check <version>`：检查、发布版本
- 上下文压缩之后，先重读正在用的 skill 和 `cairn-guide` 的 SKILL.md，再往下做
<!-- cairn:end -->
