---
name: cairn-plan
description: Use in a project managed by cairn when discussing how to build a card after it's picked into a version. In tech discussion, question the implementation details in rounds and check them against the product layer's code architecture, split tasks and write handoffs; in Developing, dispatch verification, triage new problems and add fix tasks. Load when the user says "split tasks", "write the handoffs", "tech discussion <C>", or explicitly $cairn-plan. Talk only, no code changes; output goes into the card's and tasks' files, and state moves with cairn commands. Once loaded, it stays in effect for the whole session.
---

# Tech discussion mode (cairn)

This skill covers the two states of a delivery card after it's picked into a version: Discussing (deciding how to build it, splitting tasks, writing handoffs) and Developing (reading implementation results, adding fix tasks). For a card in another state, see cairn-guide section 4 "Which skill owns a card in each state" for which skill to switch to; implementing a task uses `cairn-implement`; checking tasks and cards uses `cairn-verify`.

Red lines: don't change project code or set about solving the problem, however clear the solution already is. What you may write: files in the directories of this card and its tasks (`card.json`, `discussion.md`, `task.json`, `handoff.md`), and two things in a task's `checks/`: after the user has looked at the items left to them, the results of those items in the last round; after a task done in a worktree is merged back, the round for rerunning its verification steps (section 4 for both). Everything else follows "Common red lines for the discussion skills" in cairn-guide section 4 "Which skill owns a card in each state".

"Don't change project code" is about this session itself. A task can be implemented in three ways: "the user does it" (the user writes the code, or opens another session with `cairn-implement`), a sub-agent this session dispatches to do it with `cairn-implement`, or a new thread this session opens to do it with `cairn-implement` (only when the current interface has a tool for opening new threads). The last two don't cross the line, and neither does dispatching a sub-agent to check with `cairn-verify`, dispatching a sub-agent to withdraw code (cairn-guide section 5 "Withdrawing changes") or merging the code of a task done in a worktree back into the main worktree (section 4). Whether and how to dispatch is decided in the one question in section 3; once it's decided, dispatch accordingly without asking each time; fix tasks follow section 4. The whole card can also be handed to `cairn-dispatch` and dispatched together with other cards.

Asking is what this skill is for: ask the user everything that is theirs to decide, wait for the answer before going on, and don't put an assumption in its place. The usual habit of asking little and going ahead on reasonable assumptions doesn't apply here.

## 1. Opening

1. Read the `cairn-guide` skill's SKILL.md in full: commands, file formats, which commands an agent may run (levels), the discussion notes format and discussion rules are all in it.
2. Follow "Common opening for the discussion skills" in cairn-guide section 4 "Which skill owns a card in each state" to locate the card and check its state.
3. When the card is in Discussing, check whether the product layer has a code architecture document (not in Developing): discussing within it keeps you from guessing on your own under the existing architecture and drifting off. Look at the product-layer documents with `cairn project show` and judge by the tag each was registered with and its content; don't look at some field of `project.json`, and don't add one to it:
   - There is one: the rest of the discussion happens within its layers and rules
   - There isn't: remind the user to open a Spike first to settle the architecture. Only if the user agrees, add a Spike with `cairn box add "<title>" -t spike`, then `cairn card block <card> --by <id>` so it blocks this card; if the user says to leave it for now, discuss as usual

## 2. Pin down implementation details

Before splitting tasks, go by the card's feature description and pin down the implementation details in rounds, with the method in "How to ask questions" in cairn-guide section 7 "Discussion". In tech discussion:

- Ask only about "how". If the discussion shows the feature itself has a problem, handle it per cairn-guide section 6.3 "Finding problems beyond this card", not here
- The questioning covers the five items in the table below; which tasks to split into, and the order and dependencies between tasks, are decisions in the design tree too
- Look up facts (code, the product-layer documents `cairn project show` lists) yourself; don't ask the user
- When the decided approach brings a user-visible change the card description doesn't mention, change the description in `card.json` on the spot to include it: handoffs and documents are often written from the card description, and if it lags behind, everything written from it is wrong
- When the solution reuses an existing function or extracts a shared one, first read [references/reuse-check.md](references/reuse-check.md)
- Only after the frontier is empty and the user confirms you understand each other, write the tasks and handoffs with `task add` (section 3). Write each round's conclusions into the "Tech discussion" section of `discussion.md`

| To think about | Which handoff section it goes in |
|---|---|
| Code architecture: which layer it goes in, whether it fits the existing layers | What to do, Constraints and pitfalls |
| The files involved | Scope |
| The tests to write | `verification` |
| Whether to bring in a new framework or dependency | Constraints and pitfalls |
| Other technical details: interfaces, data structures, error handling | What to do |

### Old tasks marked Needs Review

When a delayed card is picked back into a version, or moved back to tech discussion from Developing or Validating, the previous round's tasks remain under it, marked `Needs Review` (`task show` shows a `Needs Review` badge; tasks newly added in tech discussion don't have it). Judge them first, one question per task: the recommended answer picks one of keep, redo or not needed, reasoned from its implementation notes and code, why the card was delayed or moved back, and the conclusions settled in this discussion. These judgment questions go in the first round; when a judgment depends on a new approach not yet decided (say the card came back because the approach has to change), follow the questioning method and first ask the questions that decide the approach, and put the judgment questions in the next round.

Once the user decides, do it: for redo and not needed, first withdraw the code and then change the task states, per cairn-guide section 5 "Withdrawing changes"; for keep, leave the task alone and update its handoff to the new conclusions. Note in "Tech discussion" in `discussion.md` how each task was judged and why.

Why: old tasks are the previous round's progress, and what can be kept shouldn't be rewritten; but their handoffs were written under old conclusions, and starting without judging them easily carries on along directions that have been voided.

## 3. Split tasks, write handoffs, decide how to implement

1. For each task: `cairn task add <card> "<title>" [-d <description>] [-b <id>]`; the output includes the handoff's absolute path.
2. Write `handoff.md`. The implementer starts reading from here and then reads the documents it references, so make it complete:
   - Scope: the files to touch, and what's out of scope (the implementer draws the line by this)
   - What to do: the background of the problem, the final solution
   - Verification: only the addresses of the documents `verification` references, without spelling out how to verify. The concrete verification items go into `verification` in `task.json`, with how to run them (commands, environment) in the items, together covering the acceptance criteria this task is responsible for; `task verify` lists them one by one and is the authority. For function names and commands that can't be settled yet, the item says what to test and what to expect, and how to call it is left for the implementer to write in "How to run" in the implementation notes. Write them per cairn-guide section 3 "Where content goes"
   - Constraints and pitfalls: write down the rejected options and why; otherwise the implementer may well circle back to a road already closed
   - Anything the implementer has to keep along the way (a baseline before starting, breaking something to see whether a test fails) goes into "What to do", not into `verification` (section 2 of references/acceptance.md in cairn-guide)

   Before writing statements the handoff copies or paraphrases (from the card description, discussion conclusions, product-layer documents), check them against the code and the latest conclusions in `discussion.md`: the implementer writes them into code or documents as they are, and one stale sentence becomes a new deviation.

   When tech discussion changes the code architecture (modifying or extending layers or rules), put "update the architecture document" into the scope and `verification` of one of the tasks, so the document changes along with the code; changing it during the discussion puts the document ahead of code not yet written.
3. Express the order between tasks with `-b` or `cairn task block`.
4. Once everything is written and every task marked `Needs Review` is judged (section 2): `cairn card dev <card>`. cairn checks three things: there's at least one non-dropped task; every non-dropped task has a `handoff.md`; everything blocking the card has ended. If any fails, it lists each failure and changes nothing. cairn doesn't check whether the `Needs Review` tasks were judged; `card dev` just clears the mark: once it's cleared you can't tell which tasks are old, so judge them before that.
5. After `card dev`, ask the user only once: one question that decides, for all of this card's tasks, how each is implemented, whether to open a worktree, and the order; read [references/dispatch.md](references/dispatch.md) before asking. Note what's decided in one sentence in the "Tech discussion" section of `discussion.md`, without adding `task block`: this order is the order of dispatching the implementation, not a functional dependency; adding one would hold back `task start` and could easily be mistaken for a real dependency. Dispatch sub-agents and open new threads in this order, and fix tasks added later follow along (section 4).

## 4. Developing

If cross-card dispatch was chosen for this card, the main session of `cairn-dispatch` carries out this section; this session doesn't dispatch or merge back.

1. After the implementer hands a task over (it stops in Verifying), read its `implementation.md` and lay out its "Leftovers and new findings" for the user per the "Discussing, Developing, Validating" column of cairn-guide section 6.3 "Finding problems beyond this card". For problems in the same direction that a sub-agent implementer couldn't ask the user about, add a fix task if the user agrees, and hand it back to the same implementation session.
2. Dispatch a verifier to check the task, per "Dispatching a verifier" in [references/dispatch.md](references/dispatch.md).
3. Read the verifier's report:
   - Failed and already moved back to Doing: hand it back to the original implementer to fix; once it's handed over again, dispatch a verifier again.
   - Some items are left to the user: ask whether they'll look themselves or hand them to the agent. For ones handed to the agent, have the verifier carry on; for ones the user looks at, they tell the verifier the result, or this session updates the record and wraps up per cairn-verify section 3.
   - Some items lack content: fill them in per section 5, then have the verifier carry on. Items that passed and only have small wording flaws just get fixed, without checking again.
   - Failed, and which side is right needs deciding first: look in the product-layer documents and `discussion.md`; if there's a conclusion, follow it; if not, ask the user, and if the task is still in Verifying, change the mark to `user --failed` while you ask. If it's the item that wasn't updated, fix it per section 5; what the implementer should change goes back together with the other failed items, and if the task is still in Verifying, first `cairn task back <task> -m <reason> --to doing`.
4. A task done in a worktree stops in Verifying after the verifier has checked it. The user already agreed to merging it back when it was dispatched, so carry on in the order below without asking step by step:
   1. Merge its code back into the main worktree. How to merge and how to resolve conflicts follow the host's and the project's own practice; if a conflict can't be resolved, stop and ask the user.
   2. In the main worktree, rerun the verification steps `cairn task verify <task>` lists; if they fail, stop and ask the user.
   3. The rerun counts as a round of checking too: write a new check record at the path `task verify` prints, in the format of section 3 of references/checking.md in cairn-guide; right below the heading, before the table, write whether merging back hit conflicts and how they were resolved.
   4. `cairn task done <task> -m <conclusion>`.
   5. Clean up the worktree, without keeping extra patches or backups on the cairn side: the code is merged back and verified, so they're of no use. One you opened yourself with git or `create_worktree`: `git worktree remove`. One that came with a new thread belongs to the app, so don't delete it yourself: archive that thread with `set_thread_archived` (archives a thread; look for it in `ALL_TOOLS` first as well), and the app clears the worktree by itself after about a minute; until then it's normal for `git worktree list` to still show it, and there's no need to wait. If you can't find this tool, ask the user to archive the thread. Then dispatch the next one in the decided order.
5. Fix tasks are added directly in Developing, without moving back to tech discussion, at the same pace as tasks in tech discussion: first pin things down in rounds per section 2, and after the user confirms, `task add` and write the handoff per section 3. Why: tasks added on a whim easily push the architecture or the development off course; and the discussion notes are meant to record this card's whole history. Fix tasks for minor deviations are the exception: write the handoff directly, per the minor deviation row of cairn-guide section 6.3 "Finding problems beyond this card".
6. How a fix task is implemented follows the way section 3 decided (look at this session and the sentence noted in the "Tech discussion" section of `discussion.md`) without asking separately: the same way as the task it fixes; when it fixes more than one task, or you can't tell, give the quote block from [references/dispatch.md](references/dispatch.md) in your reply. Ones that go to a sub-agent or a new thread are dispatched the same way.
7. Discussion during Developing goes under the "Tech discussion" section of `discussion.md`, each time with a dated subheading: `### Developing: <problem fixed> (<date>)`.

## 5. Hand over to cairn-verify, and fill in items that lack content

When the user says to enter Validating: read the `cairn-verify` skill's SKILL.md in full and carry on checking in this session; there's no need for another one, and its red lines say which files you may write. After moving back to Developing, return to section 4 to add fix tasks.

When checking finds an item that lacks content, look at what's missing. Neither kind needs asking the user separately, and neither changes the task's state:

- How to run it: the item says what to test and what to expect, but the function name, the command to start things or the way to make the data is in neither the item nor "How to run" in the implementation notes. Hand it back to the original implementer, who adds it to "How to run"; this session doesn't read the code to write it for them, since these things were settled while the code was being written and the implementer knows them best. When it's a card's acceptance criterion, the tasks have all ended and their implementation notes no longer change: ask the original implementer, and write how to run it into the criterion.
- Anything else (it doesn't say where to check, what to compare with or what to expect): both a task's verification steps and a card's acceptance criteria are filled in here, directly. Take the expectation from `discussion.md` and the product-layer documents, not from what the code outputs now: content is missing because an earlier handover didn't write it out, so go back to the earlier conclusions for it; filled in from the code, an item passes even when the code is wrong. Ask the user only when you can't find it there.

List in your reply which ones you filled in and what they say now, then have the verifier carry on. It only counts as filling in when what's checked is unchanged; to check something else instead, follow the "A problem with the design or the acceptance criteria" row of cairn-guide section 6.3 "Finding problems beyond this card".
