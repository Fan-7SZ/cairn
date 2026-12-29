---
name: cairn-dispatch
description: Use in a project managed by cairn when several cards already have their tasks split and are to be implemented together. Check whether the cards' tasks conflict, settle a dispatch plan with the user, then dispatch the implementation, dispatch the checking and merge back. Load when the user says "dispatch <C> and <C> together", "cross-card dispatch", or explicitly /cairn-dispatch. It writes no code itself; to split tasks, write handoffs or dispatch a single card, use cairn-plan. Once loaded, it stays in effect for the whole session.
---

# Cross-card dispatch mode (cairn)

This session is the main session: several cards are implemented together, and everything from the plan to the last merge back is run from here. It only coordinates: how to implement follows `cairn-implement`, how to check follows `cairn-verify`, and how to handle problems during Developing follows `cairn-plan` section 4. For the implementer, it's no different from a card dispatched on its own.

The red lines are the same as in `cairn-plan`: this session doesn't write project code, except to resolve conflicts when merging back. What you may write: the files `cairn-plan` may write in the directories of this batch's cards and their tasks, and the plan file `.cairn/dispatch.md`. cairn-guide says one discussion is one card; this is an exception: several cards are discussed together, and the conclusions go into each card's own `discussion.md`.

## 1. Opening

1. Read the `cairn-guide` skill's SKILL.md in full. In a linked worktree, stop and ask the user to open a session in the main worktree.
2. Look for `.cairn/dispatch.md` (next to `cards/`). If it's there, the last batch isn't finished: go through it against `cairn task ls`, say how far it got, and ask the user whether to carry on with it or discard it. A project has only one batch at a time.
3. Run `cairn card show <card>` for each card. Take only cards that are in Developing and have tasks that haven't ended; list the others, saying which step each is missing and which skill to use, and let the user decide whether to do that first or leave them out for now.

## 2. Look for conflicts

Read the tasks of these cards that haven't ended: handoffs, verification steps, dependencies. The handoffs may have been written at different times, so ones that no longer match the code count too. Look for:

- Two tasks doing the same thing
- The same interface or the same rule written differently on the two sides
- One needing the other's result without a dependency
- Changes to the same files
- Tasks that would affect each other's verification when run at the same time, such as using the same port or the same data

Tasks someone is already working on aren't dispatched again, but they count when looking for conflicts.

## 3. Settle the plan

**Conflicts first.** One question per conflict, asked in rounds, with the method in "How to ask questions" in cairn-guide section 7 "Discussion". Tasks that merely change the same files and only need an order don't get a question; put the order straight into the plan. Once settled:

- Only about who does it and who waits for whom: change the handoffs; when one needs the other's result, add `cairn task block`; in each affected card, write a dated entry in "Tech discussion" in `discussion.md`: which task of which card it concerns, and what was decided. An order that only keeps changes apart gets neither; write it only in the plan.
- A card's own approach has to change: move it back to its `cairn-plan`. First write in "Open questions" in that card's `discussion.md`: which task it conflicts with, what each side says, why both can't stay, how far the discussion got, and what you suggest, so that side can carry on without seeing this session. Then, per the level, `cairn card back <card> -m <reason> --to discussing`, with the conflict in the reason. This card isn't worked on for now, and tasks waiting for it move back in the order too. Even if only one card is left in this batch, carry on with it in this session; don't hand it back to `cairn-plan`.

**Then the plan.** Once the conflicts are cleared, make a table: for each task, who does it, where, and what it waits for. Below the table, write:

- Merging back: into the main worktree's current branch, and which ones have to go in a certain order
- Pause points: where to stop for the user to look, and what to look at
- How many at once: merging back goes one at a time, so opening too many just makes them pile up there
- Changes not yet committed in the main worktree, and whether to commit them first: a sub-agent's worktree brings them along, and they have to be kept apart when merging back; assume one the user opens doesn't get them

How to recommend who does each task and whether to open a worktree, and how to ask with the dialog, follow references/dispatch.md in cairn-plan, with one question covering the whole batch; this already is cross-card dispatch, so don't list it among the options. For every task done at the same time as others, recommend a worktree: code half-changed in place affects the rerun after another task is merged back, and gets committed along with it. A task that has to be done in place gets a stretch of its own in the order: until it's finished, checked and committed, nothing else is merged back. State in the question: agreeing to the plan means agreeing to merge back when done and to one commit per merge back, with no questions one by one afterwards.

Once the user agrees, write the plan into `.cairn/dispatch.md`: the date, the cards in this batch, which branch to merge into, and the table and the points above. It's a temporary file and isn't registered. It holds only the plan, not the progress: for progress, look at `cairn task ls`. Change it only when the plan changes or a pause point has been passed.

## 4. Implementing

Dispatch a task once everything it waits for is merged back and you aren't stopped at a pause point. Dispatching implementers and verifiers follows references/dispatch.md in cairn-plan, and what happens after a task is handed over follows cairn-plan section 4; the points below only come up when several cards are done together:

- **Merge back only one at a time.** Merging back, rerunning and `task done` follow step 4 of cairn-plan section 4; once the rerun passes, commit this task's changes before merging the next one. A task done in place also gets a commit after it's been checked. Left uncommitted, they'd be brought along into worktrees opened for later sub-agents and have to be kept apart when merging back; worktrees the user opens have to get these changes from the commits.
- **Take another look before dispatching**: whether changes merged back earlier have made this task's handoff outdated. If so, update the handoff first.
- **When merging goes differently from the plan**, say tasks finish in another order, and no other task is affected, go with what actually happens; there's no need to ask.
- **At a pause point**: say what you're asking the user to look at, and don't dispatch the ones after it; tasks already being worked on are finished and checked as usual. When the user says to continue, dispatch the next ones.
- **A conflict can't be resolved, or a rerun fails**: stop and ask the user to choose one of two: hand it back to the original implementer to fix in the main worktree, then check it again; or undo this merge back for now and let the others merge first. Until the user decides, merge back nothing else; the other tasks are still worked on and checked as usual. A round where the rerun failed gets a check record too.
- **Something else is the user's to decide**: stop and ask. Only what's affected stops; the rest goes on as usual.

Problems are discussed right in this session, and the conclusions go into the card they belong to. When an approach is overturned and a card has to move back to tech discussion or Refining, the card leaves this batch: take it out of `.cairn/dispatch.md` and handle it as in the moving-back item of section 3; if it still has tasks being worked on, stop those first; to stop a sub-agent working in a worktree, follow "A sub-agent in a worktree" in references/dispatch.md of cairn-plan.

## 5. Adding cards midway

Partway through, the user can run `/cairn-dispatch <cards...>` again to add cards: compare the new cards only with what isn't finished yet, fit them into the current plan, have the user confirm what changed, and update `.cairn/dispatch.md`.

## 6. Wrapping up

When all of this batch's tasks have ended, delete `.cairn/dispatch.md` and tell the user which cards can be validated.

Validation starts when the user says so, one card at a time: read the `cairn-verify` skill's SKILL.md in full and carry on checking in this session. The user may also want to validate a card before the whole batch is done: the code can't change while it's being checked, so nothing is merged back during that time, and work in worktrees goes on as usual. When validation fails and fix tasks are needed, follow cairn-plan section 4.
