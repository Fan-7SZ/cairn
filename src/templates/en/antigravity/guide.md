<!-- cairn:start -->
## cairn

This project uses cairn to manage cards, tasks and versions; the data is in `.cairn/`. Change state only through cairn commands, and don't touch `.cairn/cairn.db` directly; the JSON and md files in `.cairn/` can be edited directly.

When cards (C plus a number), tasks (T plus a number), version IDs (V plus a number) or version numbers come up, or a version is to be defined or merged, first read the `cairn-guide` skill's SKILL.md in full: commands, file formats, what each phase does and which commands agents may run are all in it.

- `/cairn-refine <card>`: refine a card
- `/cairn-spike <card>`: explore a Spike
- `/cairn-plan <card>`: split tasks, write handoffs, dispatch verification and add fix tasks during development
- `/cairn-dispatch <cards...>`: put several cards whose tasks are split together, set the order, dispatch the implementation, merge back
- `/cairn-implement <task>`: implement a task
- `/cairn-verify <id>`: check a finished task (T plus a number), or validate a card (C plus a number)
- `/cairn-version-check <version>`: check and release versions
- After the context is compacted, first reread the SKILL.md of the skill in use and of `cairn-guide`, then carry on
<!-- cairn:end -->
