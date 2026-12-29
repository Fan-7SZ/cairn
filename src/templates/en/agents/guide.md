<!-- cairn:start -->
## cairn

This project uses cairn to manage cards, tasks and versions; the data is in `.cairn/`. Change state only through cairn commands, and don't touch `.cairn/cairn.db` directly; the JSON and md files in `.cairn/` can be edited directly.

When cards (C plus a number), tasks (T plus a number), version IDs (V plus a number) or version numbers come up, or a version is to be defined or merged, load the `cairn-guide` skill first: commands, file formats, what each phase does and which commands agents may run are all in it.

- `cairn-refine`: refine a card
- `cairn-spike`: explore a Spike
- `cairn-plan`: split tasks, write handoffs, dispatch verification and add fix tasks during development
- `cairn-dispatch`: put several cards whose tasks are split together, set the order, dispatch the implementation, merge back
- `cairn-implement`: implement a task
- `cairn-verify`: check a finished task (T plus a number), or validate a card (C plus a number)
- `cairn-version-check`: check and release versions
<!-- cairn:end -->
