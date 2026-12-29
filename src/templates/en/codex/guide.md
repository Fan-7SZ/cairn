<!-- cairn:start -->
## cairn

This project uses cairn to manage cards, tasks and versions; the data is in `.cairn/`. Change state only through cairn commands, and don't touch `.cairn/cairn.db` directly; the JSON and md files in `.cairn/` can be edited directly.

When cards (C plus a number), tasks (T plus a number), version IDs (V plus a number) or version numbers come up, or a version is to be defined or merged, first read the `cairn-guide` skill's SKILL.md in full: commands, file formats, what each phase does and which commands agents may run are all in it.

- `$cairn-refine <card>`: refine a card. Use it when the user says "refine <C>" or "continue refining"
- `$cairn-spike <card>`: explore a Spike. Use it when the user says "explore <C>" or "continue exploring"
- `$cairn-plan <card>`: split tasks, write handoffs, dispatch verification and add fix tasks during development. Use it when the user says "split tasks", "write the handoffs" or "tech discussion <C>"
- `$cairn-dispatch <cards...>`: put several cards whose tasks are split together, set the order, dispatch the implementation, merge back. Use it when the user says "dispatch <C> and <C> together" or "cross-card dispatch"
- `$cairn-implement <task>`: implement a task. Use it when the user says "implement <T>", "start <T>" or "implement from the handoff"
- `$cairn-verify <id>`: check a finished task (T plus a number), or validate a card (C plus a number). Use it when the user says "verify <T>", "check <T>", "validate <C>" or "enter Validating"
- `$cairn-version-check <version>`: check and release versions. Use it when the user says "check <version>", "is <version> ready to ship" or "release <version>"
- When the user says any of the above, that counts as naming the skill: first read its SKILL.md in full, then follow it until the user moves on to something else
- After the context is compacted, first reread the SKILL.md of the skill in use and of `cairn-guide`, then carry on
<!-- cairn:end -->
