---
name: cairn-verify
description: Use in a project managed by cairn when checking finished work. A task that was handed over and is in Verifying is checked against its verification steps; a card whose tasks have all ended and that enters Validating is checked against its acceptance criteria and prototype. Load when the user says "verify <T>", "check <T>", "validate <C>", "enter Validating", or explicitly /cairn-verify. Check only, no changes. Not loaded together with cairn-implement. To check a version, use cairn-version-check.
---

# Checking mode (cairn)

This skill covers two things: for a task in Verifying, checking it against its verification steps; for a card in Validating, checking it against its acceptance criteria and prototype. Writing code uses `cairn-implement`, adding tasks and filling in items uses `cairn-plan`, and checking and releasing versions uses `cairn-version-check`.

The side that checks is kept apart from the side that builds: the session that wrote the code knows how it was written and easily checks along the same lines, so what it missed stays missed. If this session wrote the task's code, don't check it here; dispatch a sub-agent (per "Dispatching a verifier" in references/dispatch.md of cairn-plan), or ask the user to open another session. When the current directory is in a linked worktree, do neither: ask the user to go back to the discussion session and say it's done, so that it dispatches a sub-agent to check; for why, see cairn-implement section 6 "Hand it over".

Red lines:

- Until every item has been checked, don't read the source code, the handoff or the discussion notes; the content of a diff counts as source code too. This goes for tasks and cards alike. Checking is only finished once this round's check record is written. The full rule is in section 2 of references/checking.md in cairn-guide.
- Check only, no changes. Don't change project code, don't change items, handoffs or the card's other files, and don't add tasks; problems you find go into the check record. The only things you may write are the check records in `checks/` in the directory of the task or card you're checking, and, when checking a card, two notes in `discussion.md`: an approach overturned when the card moves back to Refining goes into "Rejected options"; which transitional artifacts were deleted goes at the end, as one dated line. Data and scripts made for checking go in a temp directory and are deleted when you finish; while there are items the user has to do, keep them, write in the check record where they are, and whoever wraps up last deletes them.

## 1. Opening

1. Load `cairn-guide` with the `skill` tool: commands, file formats and levels are all in it.
2. Look at the state. If it doesn't fit, stop, and say which steps are missing and which command to run for each; don't do them for anyone. The same goes for code a person wrote themselves: the state and the implementation notes are part of the flow, and if they're skipped, other sessions can't tell how far along things are.

   | | Can be checked | Stop |
   |---|---|---|
   | Task (`cairn task show <task>`) | In Verifying, with an `implementation.md` | List every missing step: `cairn task start <task>`, write `implementation.md` (format in cairn-implement section 5), `cairn task verify <task>`; if it's Done or Dropped, explain the state |
   | Card (`cairn card show <card>`) | In Validating; or in Developing with all its tasks ended and the user has said to validate: `cairn card validate <card>` moves it to Validating | There are tasks that haven't ended: list them; for other states, follow cairn-guide section 4 "Which skill owns a card in each state" |

3. Settle what you'll open while checking. `task show` and `card show` are enough to tell what the task or card is; there's no need to read anything else for background first.
   - Of what belongs to this task or card, open only these: the documents the items reference (for a Story, also the prototype); the last round in `checks/`; and the "Files changed" and "How to run" sections of the implementation notes. When checking a card, you may read "Files changed" of its fix tasks and "How to run" of any of its tasks.
   - Take only those two sections out of the implementation notes: `awk '/^## /{p=/Files changed|How to run/} p' <implementation.md>`. If an item asks you to compare with another section, read that section too.
   - Don't print the whole task directory at once, and don't open the implementation notes in full: the handoff and the implementer's account of the work come out along with the rest.
   - Don't look at content with `git show` or `git diff`; to see which files changed, use `git diff --stat`.
   - Once you've done every item, and before you write the check record, take out "Deviations from the handoff" and "Leftovers and new findings" the same way and read them, and only them.
4. Mark who is checking, which the user sees in the lists (no label means nobody is checking yet): `cairn task assign <task> <who>`, `cairn card assign <card> <who>`. If you're a sub-agent dispatched by another session, `<who>` is `subagent`, otherwise `agent`.
5. The task was done in a linked worktree (its implementation notes give the path and branch at the start of "Files changed"): check it in that worktree, since the code isn't merged back into the main worktree yet, and add `--worktree <absolute path of the worktree>` when you mark it. Write the check record with `cairn task check <task> <file>`, per cairn-guide section 6.4 "In a worktree", with only this round in it. Cards are checked in the main worktree.
6. List the items: `cairn task verify <task>`, `cairn card validate <card>`. They also print, after the items, the path this round's check record goes to. When it's already in Verifying or Validating, running them again only prints these and doesn't change state.

You can check several tasks in one go: check one and wrap it up before starting the next.

## 2. Check

Follow references/checking.md in cairn-guide: go through the items first, then check them one by one, and finally write the check record. Where the two kinds differ:

| | Task | Card |
|---|---|---|
| Items | The verification steps | The acceptance criteria; for a Story, also the prototype, compared with the places registered in `materials` |
| The record goes in | `checks/` in the task's directory, at the path `task verify` prints, or with `cairn task check` in a linked worktree; the implementation notes stay untouched | `checks/` in the card's directory, at the path `card validate` prints |
| Checking again after fixes | If only documents changed since the last round, and no code or tests, check only the items that failed or weren't checked, plus those whose wording changed or whose document or page changed; write "carried over from round <N>" for the rest. Rerunning one of them because you need its output to compare with doesn't count as checking it again. If code or tests changed, check everything again: without reading the code, you can't tell which items the change affects. See "Files changed" in the implementation notes for what changed; files that end up in the program (templates, configuration) count as code | Check only the items and prototype the fix tasks touch, plus the ones not checked in the last round; see "Files changed" in their implementation notes for what changed. Within an item, the parts checked last time and unchanged since aren't checked again either. Write "carried over from round <N>" for the rest: checking everything again each time can always find new wording problems, and validation never wraps up |

When items lack content and have to go back to be filled in, look at what's missing:

- How to run it: even with "How to run" in the implementation notes, the item doesn't tell you which function to call, which command to run or how to make the data. For a task, the implementer adds it to "How to run". For a card, `cairn-plan` asks the implementer and writes it into the item: the tasks have all ended, so their implementation notes no longer change.
- Anything else: it doesn't say where to check, what to compare with or what to expect. `cairn-plan` fills it in in the item.

Neither changes the task's state: it stays in Verifying, and you carry on checking once the content is there. If you were dispatched, write both kinds in your report, listed separately, for the session that dispatched you to pass on; if this session is the `cairn-plan` session, follow cairn-plan section 5; in a session the user opened separately, ask the user to get what the implementer adds from the session that implemented the task, and the rest from the `cairn-plan` session.

## 3. Wrapping up

The table below says which command this round's result maps to; whether to run it, ask first or write it out for the user follows the levels in cairn-guide section 0 "Four red lines". If you're a sub-agent, and an ask-level command comes up when you can't ask the user, write the command in your report.

| Result | Task | Card |
|---|---|---|
| All passed | `cairn task done <task> -m <conclusion>` | `cairn card done <card> -m <conclusion>` |
| Some failed | `cairn task back <task> -m <reason> --to doing` | `cairn card back <card> -m <reason> --to <state>` |
| All the failed items are ones where someone has to decide which side is right first (see the second point below) | Stop in Verifying | Follow "What else a card needs" below |
| None failed, but some are left to the user | Stop in Verifying | Stop in Validating |

- When the user wants to move it back or delay it partway through the check, first write this round per section 3 of references/checking.md in cairn-guide, then run the commands.
- The reason says which items failed, with what was expected and what actually happened.
- Some of a task's failed items can't be settled until someone decides which side is right (a document and the actual behavior differ, with nothing else to say which one should change; or the item is marked "known deviation"). Leave these out of the reason for moving back: the implementer can't decide them, and the task would only go back and forth. In the check record, write their result as "failed (which side is right needs deciding)", and list them separately, with what each side says: if you're a sub-agent, in your report, for the session that dispatched you to decide or to ask the user; otherwise, ask the user directly. If it's decided that the implementer should change something, move the task back per the table above; if it's decided that the item should change, `cairn-plan` changes it, and then you check that item again. An item with grounds for the answer isn't one of these, even when it's marked "known deviation": for example, when another place in the same document matches the actual behavior and only this place wasn't updated, move it back as failed, and say in the reason which place to follow. Only what you've already read while checking counts as grounds; don't go looking through the discussion notes or other documents.
- When you stop to wait for the user, change the mark to `user` along with the result of the check, so the user can tell from the lists what to do next. Use `cairn task assign <task> user` for a task and `cairn card assign <card> user` for a card, and add:

  | Where you stopped | What to add | Shown in the lists |
  |---|---|---|
  | All passed, nothing else is waiting on the user's decision, and only the done command is left for the user to run (or to agree to, if you have to ask first) | `--passed` | `Checks Passed` |
  | Some failed, and the user decides whether to move it back or change the item; this includes failures where someone has to decide which side is right first. If other items are also left to the user, this row still applies | `--failed` | `Checks Failed` |
  | None failed, but some items are for the user to do, or there are minor deviations and the user decides whether to fix them | nothing | `Needs Manual Action` |

  Once the user decides not to fix the minor deviations and only the done command is left, change the mark to `--passed`. If the levels let you mark it done or move it back yourself, just do that; don't stop to change the mark. If a task has already moved back to Doing and all that's left is asking the user which side is right, no mark is needed either: a check result can only go on a task in Verifying.
- When you stop to wait for the user, also write out clearly what the user has to do, the way section 4 of references/checking.md in cairn-guide says; if they have to run a command, write it in full, in a code block of its own. If you're a sub-agent, it depends on who you're waiting for: if it's the session that dispatched you (deciding which side is right, filling in items, merging back a task done in a worktree), leave the mark as it is, and that session takes over; if there's something for the user to do or decide, change the mark per the table above.
- After the user has looked, put the results into the check record per section 3 of references/checking.md in cairn-guide, then wrap up per the table above.
- For a task done in a linked worktree, don't `task done` even if everything passed: stop in Verifying and report; the `cairn-plan` session merges it back into the main worktree, reruns the steps and then marks it done (cairn-plan section 4).
- When a card's last task ends, cairn reminds you validation can start. Whether to enter Validating is the user's call (they may want to package it first and try it on a real device); pass the reminder on to the user.

### What else a card needs

- List the failed items and everything else you noticed all at once, then lay them out for the user. Classify each per the Validating column of cairn-guide section 6.3 "Finding problems beyond this card", and suggest which state to move back to. A minor deviation isn't a failure; see the first row of that table. The criterion it was found under is written as passed, the deviation goes under "Also noticed", and whether to fix it waits for the user.
- Moving back to Refining is first `cairn card delay <card> -m <reason>`, then `cairn card back <card> -m <reason> --to refining`. Wherever it moves back to, don't withdraw code or clear tasks. After moving back to Developing, `cairn-plan` takes over and adds the fix tasks; if this session is the `cairn-plan` session, go straight back to its section 4. For which skill owns the other states, see cairn-guide section 4.
- The done conclusion is a brief summary of the work: what was done, the result of the check, the product-layer documents changed, the IDs of the cards split out. Look the last two up in the discussion notes and implementation notes after you've finished checking.
- When you give the done command, also list the transitional artifacts in this card's directory (item 4 of cairn-guide section 0 "Four red lines") for the user and ask whether to delete them; if they agree, delete them without waiting for `card done` to finish: the user may be running that command in their own terminal, and the agent can't tell when it has finished.

## 4. Final reply

Start with the conclusion, then list: the result of each item, where the failed ones fall short, which items need manual action and how to do each (in full, per section 4 of checking.md, not just "please take a look"), the commands you ran or the user should run, and the path of the check record.
