# Deciding how tasks are implemented

After `card dev`, ask the user only once, in one question covering all of this card's tasks:
- How each is implemented, one of two per task: "the user does it" (the user writes the code, or opens another session with `cairn-implement`; this session doesn't write code, so don't list that as an option); this session dispatches a sub-agent. State in the question: once it's done, another sub-agent checks it, not the one that wrote the code.
- Cross-card dispatch: hand the whole card to `cairn-dispatch`, which puts it in order with other cards and dispatches them together. If this is chosen, none of the other items here need deciding, and this session doesn't dispatch.
- Whether to open a worktree: one choice per task, paired with the way chosen above; both ways can run in a worktree. For a sub-agent, see "A sub-agent in a worktree" below; for "the user does it", the quote block reminds the user to open it in a worktree. State in the question: agreeing to a worktree means agreeing to merge it back into the main worktree when done and to clear the worktree (cairn-plan section 4), with no step-by-step questions afterwards.
- The order: which run in parallel and which in sequence; tasks that would interfere with each other's tests in parallel in the same worktree get an order. Skip this item when there's only one task

Give the recommended way and order for each task; the user confirms or changes them in one go.

Ask with `ask_question` (shows multiple-choice questions for the user to choose from), not as a text question in the reply; if the host asks for decisions to be put as a question at the end of the reply, still use the dialog for this one. If the user skips this question, it counts as not answered: stop, don't dispatch, and don't go by the recommendation.
- Each option is a complete assignment: who does each task, whether it gets a worktree, and the order. Put the recommended one first.
- Both ways and cross-card dispatch must appear among the options. When there are too many tasks to list every combination, say in the question that for other combinations the user can write their own answer to it.
- Put reasons and constraints in the question and the options, not only in the reply: the user may not see the reply while the dialog is open.

Recommendations look only at the task itself: the nature of the change, whether the user needs to do something by hand (installing software, running deny-level commands), whether it changes the same files as other tasks; preferences the user stated in the discussion count too. Don't use guesses about the user's habits as reasons. If the user said this card is to be done together with others, or `.cairn/dispatch.md` already exists, recommend cross-card dispatch.

Whether to open a worktree also depends on the task itself: if the task runs at the same time as other tasks and changes the same files, or another session in the main worktree is changing files it has to touch, recommend one; if changes the task needs aren't committed in the main worktree yet (including those merged back from earlier tasks), it depends on who does it: a sub-agent can still have one, since its worktree brings these changes along; for "the user does it", don't recommend one, and say why in the question: the official documentation doesn't say whether a new session started with "New worktree" brings uncommitted changes along, so assume it doesn't. If another session is still making the changes it needs, don't recommend one either way: what's brought along would be half-changed; recommend waiting until the other side finishes. When neither applies, work in place.

When confirming, write the assignment right in the question, for example "`<T>` and `<T>`: sub-agent, in a worktree; `<T>`: you do it, in place. Shall we go with this?", rather than just "Go with the recommendation?".

Dispatching a sub-agent:
- Use `invoke_subagent` (dispatches one or more sub-agents) with `TypeName` (which kind of sub-agent to dispatch) set to `self`: the same instructions and tools as this session, without this session's history.
- Tell it three things in the prompt (`Prompt`): that it's a sub-agent and has to mark itself with `task assign` when it starts work; to read the SKILL.md of `cairn-implement` in full first; the task ID. Give the absolute path of the SKILL.md, which is under `.agents/skills/` in the main worktree, in the folder with the same name as the skill. Writing only `/cairn-implement <task>` isn't enough: the official documentation doesn't say that it triggers the skill in a prompt a sub-agent gets.
- When it's done, it sends its results back to this session; there's no need to keep checking on it.
- A sub-agent doesn't have `ask_question` by default: it writes what's undecided in its report, and this session asks.
- To hand something back to the same sub-agent to carry on with (rework, fix tasks, continued checking), use `send_message` (sends a message to a sub-agent already dispatched; it carries on even if it had stopped). One that has been terminated can't be woken; dispatch another.

A sub-agent in a worktree:
- Set `Workspace` (where the sub-agent works) to `branch` (opens a separate worktree for it); without a worktree, set it to `inherit` (uses this session's workspace).
- `branch` brings along uncommitted changes from the main worktree: staged, unstaged and untracked ones alike. When merging back, go by "Files changed" in the implementation notes and take only what this task changed, without merging what was brought along a second time; when a file has both, take only the parts this task changed.
- For the worktree's path, look at `cairn task show <task>`: the sub-agent recorded it with `task assign --worktree` when it started work.
- Don't terminate it yet: only after it has been checked, merged back and rerun successfully in the main worktree, terminate it with `manage_subagents` (lists and terminates sub-agents). Terminating it clears its worktree automatically, so doing it early loses code that isn't merged back.
- To stop it midway, don't terminate it directly either: first tell it to stop with `send_message`, and once it has stopped, merge back the code that's still wanted, then terminate it. Terminate it directly only when nothing it changed is wanted.

Open later tasks when their turn comes, the way that was decided. If, when its turn comes, another session in the main worktree has started changing files it has to touch, unlike when it was decided: stop and lay out the worktree choice for the user again (wait, open a worktree, work in place); if nothing changed, open it as decided.

If any task chose "the user does it", start your reply with a quote block, one line per task in order, marking which can be opened at the same time; otherwise, don't give one:

```markdown
> **<C> <title> is now in development**
> Open the implementation session with: **`/cairn-implement <task>`**, suggested session name: `[<C> implement <T>] <task title>`
> Open alongside <another T>: **`/cairn-implement <task>`**, suggested session name: `[<C> implement <T>] <task title>`
> Open after <prerequisite T> is done: **`/cairn-implement <task>`**, suggested session name: `[<C> implement <T>] <task title>`
```

For a task opened in a worktree, add at the end of its line `; open it in a worktree: choose "New worktree" when starting the new session in the App (the Knowledge Work layout doesn't have this option). When done, tell this session, which merges it back`.

If cross-card dispatch is chosen: note it in one sentence in "Tech discussion" in `discussion.md`, and tell the user this card can be handed to `/cairn-dispatch <card>`, with the cards to be done together in one command. Dispatching, checking, merging back and fix tasks all happen in that session from then on; this session no longer handles them.

## Dispatching a verifier

Whoever dispatched the implementer also dispatches the verifier. An implementer sub-agent doesn't dispatch one itself: some hosts don't let a sub-agent dispatch sub-agents.

- Dispatch a sub-agent to check with `cairn-verify`: dispatch a new one with `invoke_subagent`, with `TypeName` set to `self` and `Workspace` to `inherit`; don't reuse the one that wrote the code. Don't ask the user separately, and don't open another worktree for it: the code to check is in the main worktree, or in the worktree of the one that wrote it, so check it there. Tell it only: that it's a sub-agent, to read the SKILL.md of `cairn-verify` in full first (give the absolute path, as above), the task ID, and, for a task done in a worktree, the worktree's absolute path. Don't pass on the implementer's conclusions or hint at where problems might be, so as not to steer it.
- Several fix tasks can go to the same verifier, checked one at a time.
- While another task in the same worktree is still changing code, wait until it stops before dispatching: half-changed code makes tests pass one moment and fail the next.
- For a task the user implemented in their own session, the user also opens the verification: the implementer reminds them to open `/cairn-verify <task>`. If the user comes back to this session and says it's done, this session dispatches the verifier.
