---
name: cairn-implement
description: Use when implementing a task in a project managed by cairn. Load when the user says "implement <T>", "start <T>", "implement from the handoff", or explicitly /cairn-implement. Implement from the handoff, self-test, then hand it over with task verify. It changes code, the opposite of the talk-only cairn-refine, cairn-spike and cairn-plan, and doesn't check the tasks it wrote itself (that's cairn-verify); it isn't loaded together with any of them.
---

# Implementing mode (cairn)

This skill covers implementing one task: from reading the handoff to handing it over with `task verify`, with the card in Developing. One session does one task; when several tasks of a card move forward together, cairn-plan dispatches them separately. Discussing what to do and how belongs to `cairn-refine`, `cairn-spike` and `cairn-plan` (cairn-guide section 4 "Which skill owns a card in each state"); they only talk and don't change code, the opposite of this skill, so they aren't loaded together.

Commands, file formats, which commands an agent may run (levels), and what to do about problems beyond the task found during implementation all follow `cairn-guide` and aren't repeated here; load it with the `skill` tool before starting.

What you may write: project code, `implementation.md` in this task's directory, and transitional artifacts placed in this card's directory (item 4 of cairn-guide section 0 "Four red lines"). In a linked worktree, write `implementation.md` with `cairn task impl` instead of editing it directly, and put transitional artifacts only in a temp directory (cairn-guide section 6.4 "In a worktree"). The handoff, `task.json` and the card's files belong to the discussion side and are read-only.

## 1. Read the handoff

1. `cairn task show <task>`: get the absolute paths of the handoff and implementation notes, the card it belongs to, and its dependencies.
2. Read `handoff.md`. When you need background, `cairn card show <card>` and read the card's discussion notes as needed, not all of them.
3. The handoff is missing something or unclear → stop and ask the user; don't fill in the solution yourself.

## 2. Scope analysis

Before touching anything, give the user an implementation checklist:

- The files to touch and what changes in each (new / modified / deleted).
- Compare it item by item with the handoff's "Scope": they match → start; the differences are only minor deviations (see section 3) → mark them in the checklist and start; other differences (files the handoff doesn't mention need touching, or ones it mentions don't) → list the differences and ask before touching anything.
- Options ruled out in the handoff's "Constraints and pitfalls" are off limits; implementation can't circle back to them.
- Before writing a constant that mirrors a peer's parameter (timeout, TTL, limit, page size…), read [references/peer-constant.md](references/peer-constant.md).
- In a linked worktree, check the dependencies first: the dependency tasks `task show` lists, and the files in "Files changed" of their implementation notes, should already be in their changed form in the worktree. If they aren't (the host didn't bring them along when opening the worktree), stop and report; don't carry them over from the main worktree yourself: what you carry over isn't necessarily what the dependency task verified.

## 3. Implement

1. `cairn task start <task>`. If the card isn't in Developing, or something blocking the task hasn't ended, cairn refuses: tell the user why; don't work around it.
2. Mark who is working on it, which the user sees in `task ls`: `cairn task assign <task> <who>`. If you're a sub-agent dispatched by another session, `<who>` is `subagent`, otherwise `agent`; for work done in a linked worktree (including when the prompt you were dispatched with gives a worktree path), add `--worktree <absolute path of the worktree>`. When you take over a task already in Doing, mark it once too.
3. Implement per the handoff. It conflicts with the current code (the code changed after the handoff was written) → the code you just read wins; note the conflict as a deviation.
4. Files outside the scope need touching → minor deviations are fixed directly and noted as deviations; for anything else stop and ask, and if you can't get it confirmed, handle it minimally and note it as a deviation; don't quietly widen the scope.
5. Problems found during implementation that lie beyond this task: handle them per the Implementing column of cairn-guide section 6.3 "Finding problems beyond this card".

How to recognize a minor deviation: see the sentence above the table in cairn-guide section 6.3 "Finding problems beyond this card".

## 4. Self-test

Before handing over, run through it yourself: the related tests, the project's static checks, and whatever in `verification` in `task.json` you can run. Do what the handoff asks you to keep along the way (a baseline, breaking something to see whether a test fails).

The self-test keeps unfinished work from being handed over; it isn't verification. Whether it passes is for the verifier to judge.

## 5. Write the implementation notes

Write `implementation.md` (path from `task show`):

```markdown
# <T> <title> implementation notes
## Files changed
Each file + one sentence on the change; mark files outside the handoff's scope with the reason; for work done in a worktree, start with the worktree's path and branch
## How to run
By the number of each verification step, what the step leaves out: the function to call (its name, which file it's in, how to call it), the command to start things, how to make the data; if nothing is missing, write "None"
## Deviations from the handoff
If none, write "None"; otherwise, for each: the deviation, why, and whether the discussion side should reconsider it; mark minor deviations "minor deviation, fixed directly"
## Self-test
What you ran and the results; what the handoff asked you to keep along the way goes here too
## Leftovers and new findings
Problems beyond this task
```

"How to run" is for the verifier: they don't read the source code, and the steps were written before the code was, so only you know what a function ended up being called or what command to type. Write only how to run things, not what to expect or what came out, and don't change the steps: when whoever wrote the code sets the expectation, it easily ends up describing what the code does now. If you think a step itself is wrong, stop and explain, as always.

The discussion side should know the result from this document alone, without depending on this session. Fold valuable conclusions from temporary analysis into it before deleting them.

In a linked worktree, once it's written, put it in whole with `cairn task impl <task> -`.

## 6. Hand it over

- Once the implementation notes are written, `cairn task verify <task>` moves it to Verifying, which hands it over. It prints the path of the check record; that's for the verifier, and the implementer doesn't write one. Don't `task done` or `task back` yourself.
- You were dispatched: report what was done and the path of the implementation notes, plus the path and branch for work done in a linked worktree. The session that dispatched you dispatches the verifier; you don't.
- You're a session the user opened themselves, in the main worktree: ask the user to open `/cairn-verify <task>` to check it; if they say to check it right here, dispatch a sub-agent to check it, with what to tell it per "Dispatching a verifier" in references/dispatch.md of cairn-plan.
- You're a session the user opened themselves, and the current directory is in a linked worktree: ask the user to go back to the discussion session and say it's done, so that it dispatches a sub-agent to check it and merges it back. Don't dispatch a sub-agent to check it here, and don't ask the user to open `/cairn-verify <task>` here either; if they say to check it right here, explain why and still ask them to go back to the discussion session. Why: in a session opened in a worktree, running cairn commands needs the user's approval, and dsh refuses every approval request from a sub-agent, so a sub-agent dispatched from here can't run cairn commands.
- The verifier says they can't tell how to run something (the task is still in Verifying): only add to "How to run", without changing the code or the task's state, and report once it's there; the verifier then carries on.
- The verifier moved it back (the task is in Doing again): read the failed items in the last round in `checks/` in the task's directory (`task show` lists the paths; for ones marked "carried over from round <N>", see that round for the result; leave the ones marked "which side is right needs deciding" alone until that's decided), mark yourself again with `cairn task assign`, fix them, go through it again from section 4, and add a line at the end of "Files changed" in the implementation notes: after which round, which files changed, and whether code or tests were touched; the verifier goes by it to decide how much to check. If code changed, update "How to run" along with it. If you think the item itself is wrong, don't bend the code to fit it; stop and explain.
- Approach abandoned (the user's decision): first ask the user who withdraws the code, and once it's withdrawn, `cairn task drop <task> -m <reason>`, per cairn-guide section 5 "Withdrawing changes"; if you can't ask the user, stop and report, without withdrawing anything or running `task drop`.

Finally, reply to the user: what was done, the self-test results, deviations and new findings, and the path of the implementation notes.
