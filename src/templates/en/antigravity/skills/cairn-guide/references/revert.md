# Withdrawing changes

On three occasions, tidy up tasks and code per this document: the user decided to drop the card; in tech discussion, the user judged a task marked `Needs Review` as redo or not needed; during implementation, the user decided a task's approach is abandoned. Delaying and moving back to tech discussion or Refining don't withdraw anything; see "Withdrawing changes" in SKILL.md section 5. Below follows that section's order: withdraw the code → change the task states → change the card.

## 1. List the tasks to handle

When dropping a card, look at the card's non-dropped tasks; when judging old tasks, only those judged redo or not needed; when a single task is abandoned, only that one. By state:

- Doing, Verifying and Done ones changed code and need withdrawing
- Todo ones never touched code and need no withdrawing
- Dropped ones are left alone; dropping them already counted as withdrawing

For tasks that never changed code, skip sections 2 and 3, and don't ask who withdraws.

## 2. Who withdraws

Before starting, ask the user who withdraws the changes, and follow the answer:

- The user chooses the agent, in a discussion session (refining, exploring, tech discussion): dispatch a sub-agent to withdraw them; this session doesn't change code itself. Give the sub-agent: which tasks to withdraw, the files listed in "Files changed" of their implementation notes, and the known commits. The sub-agent withdraws only these changes, restoring the code, doesn't run cairn commands that change state, and reports which commits or files it withdrew for each task; the session that dispatched it runs the state-changing commands.
- The user chooses the agent, in an implementation session: the implementer withdraws them itself.
- The user withdraws them: wait until the user says they're done before going on.
- You can't ask the user (say, you're a dispatched sub-agent): stop and report; don't withdraw anything, and don't change task or card states.

## 3. How to write the reason

For tasks moved back to Todo or dropped, the reason says what was withdrawn, for example `-m "withdrew a1b2c3d (attachment storage layer)"`:

- Withdrawn by an agent: write it from the sub-agent's report, or from what the implementer withdrew itself
- Withdrawn by the user: look at the git history read-only and write which commits were withdrawn; don't check file by file

## 4. Change task states

When dropping a card in Validating, cairn doesn't let its tasks move back, so first `cairn card back <card> -m <reason> --to developing`. When judging old tasks the card is in Discussing, so there's no such step.

Change each task per the table below, in any order: moving back to Todo, removing and dropping all ignore dependencies. After each change, read the notices after the result (section 5). Tasks judged keep aren't touched and aren't in the table.

| Task state | Judged redo | Judged not needed | Dropping the card |
|---|---|---|---|
| Todo | Leave it; update the handoff | `cairn task rm <task>` | Leave it; it's dropped along with the card |
| Doing, Verifying | Withdraw the changes, `cairn task back <task> -m <reason> --to todo`, update the handoff | Withdraw the changes, `cairn task drop <task> -m <reason>` | Withdraw the changes, `cairn task back <task> -m <reason> --to todo` |
| Done | Same as the row above | Withdraw the changes, `cairn task back <task> -m <reason> --to todo`, then `cairn task rm <task>` | Same as the row above |
| Dropped | Leave it | Leave it | Leave it |

A single task abandoned: withdraw the changes, `cairn task drop <task> -m <reason>`; other tasks are left alone.

- Tasks judged redo move back to Todo, and their handoffs are updated to the new conclusions: the old handoff was written under the old conclusions, and starting without updating it easily carries on along directions that have been voided.
- Tasks judged not needed take three routes by state because cairn only lets Todo tasks be removed and Doing and Verifying tasks be dropped: Done ones can only move back to Todo first and then be removed.
- Before dropping a card, move its tasks back to Todo: dropping a card requires every non-dropped task to be in Todo, and they're dropped along with the card; code left behind from abandoned work is just dead code.
- Before removing a Done task, write what it did and what was withdrawn into "Tech discussion" in `discussion.md`: `task rm` deletes its handoff and implementation notes along with it.

## 5. Read the notices after the result

When moving a task back to Todo, dropping or removing it, or dropping a card touches work that depends on it, cairn adds a notice after the result: dropping and removing list the cards and tasks no longer blocked by it; moving back to Todo lists the ones it blocks that have already started. Glance at it after each task change and after dropping the card:

- The notice lists only tasks of this card being handled together this time: carry on.
- It lists cards or tasks of other cards: stop, tell the user which ones and that they build on this task or card, and let the user decide; for now, don't go on changing other tasks' states, and don't change the card. Don't `unblock` on your own, and don't touch other cards: that work may build on the withdrawn changes, and whether it still holds is for the user to judge.

## 6. Change the card

- Dropping the card: `cairn card drop <card> -m <reason>`, then read the notices after the result per section 5
- Judging old tasks: once they're judged and the handoffs are all written, `cairn card dev <card>`, which clears the `Needs Review` marks (cairn-plan section 3)
- A single task abandoned: the card is left alone

After judging old tasks, note it in "Tech discussion" in `discussion.md`: how each task was judged and why, and which tasks were removed. Dropping a card needs no separate note; the reason is in `card drop -m`.

All the commands above follow the levels in SKILL.md section 0 "Four red lines".
