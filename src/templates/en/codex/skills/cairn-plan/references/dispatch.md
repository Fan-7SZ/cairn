# Deciding how tasks are implemented

After `card dev`, ask the user only once, in one question covering all of this card's tasks:
- How each is implemented, one of three per task: "the user does it" (the user writes the code, or opens another session with `cairn-implement`; this session doesn't write code, so don't list that as an option); this session dispatches a sub-agent (tool `spawn_agent`); this session opens a new thread (tool `create_thread`, which opens a session the user can see and talk to directly; list it only when the current interface has this tool. `create_thread` and `create_worktree` aren't always listed directly among your tools: look for them by name in `ALL_TOOLS` first, where the name may carry a prefix, and only when they aren't there do they count as missing). State in the question: once it's done, another sub-agent checks it, not the one that wrote the code; a new thread doesn't notify this session when it's done, so the user has to come back and say so.
- Cross-card dispatch: hand the whole card to `cairn-dispatch`, which puts it in order with other cards and dispatches them together. If this is chosen, none of the other items here need deciding, and this session doesn't dispatch.
- Whether to open a worktree: one choice per task, paired with the way chosen above; don't list it where one can't be opened. For a new thread, list this pairing only when `create_thread` can specify a worktree; when it can't, a new thread only works in place, and a task that needs a worktree goes to a sub-agent or to the user instead. How to open the worktree for a sub-agent or a new thread is below; for "the user does it", the quote block reminds the user to open it in a worktree. State in the question: agreeing to a worktree means agreeing to merge it back into the main worktree when done and to clear the worktree (cairn-plan section 4), with no step-by-step questions afterwards; a new thread's worktree is only cleared once that thread is archived, so state that too when this pairing is listed.
- The order: which run in parallel and which in sequence; tasks that would interfere with each other's tests in parallel in the same worktree get an order. Skip this item when there's only one task

Give the recommended way and order for each task; the user confirms or changes them in one go.

If you have `request_user_input_async` (shows options for the user to choose from; it returns without waiting for the answer, which arrives later as a user message), ask with it, and state in the question that this one must be answered; without an answer, wait, and don't dispatch on an assumption. The options may no longer be visible once this turn ends (the desktop app collapses them), so write the whole question out again in the reply that ends the turn. Without this tool, write it only in the reply, then stop and wait for the answer.

A question written in the reply has to be complete: each of the three ways and cross-card dispatch as a numbered option, the pairings that can have a worktree listed too, and the recommended one marked; what the points above say to state (another sub-agent checks it, the user has to come back and say a new thread is done, agreeing to a worktree means agreeing to merge back and clean up) goes in the question. Only saying which way you recommend, or "waiting for you to choose", doesn't count as having asked. Either way of asking follows these points:
- Each option is a complete assignment: who does each task, whether it gets a worktree, and the order. Put the recommended one first.
- All three ways and cross-card dispatch must appear among the options (one fewer when there's no `create_thread`). When there are too many tasks to list every combination, say in the question that the user can write other combinations themselves.
- When showing options, put reasons and constraints in the question and the option descriptions, not only in the reply: the user may not see the reply while the dialog is open.

Recommendations look only at the task itself: the nature of the change, whether the user needs to do something by hand (installing software, running deny-level commands), whether it changes the same files as other tasks; preferences the user stated in the discussion count too. Don't use guesses about the user's habits as reasons. If the user said this card is to be done together with others, or `.cairn/dispatch.md` already exists, recommend cross-card dispatch.

Whether to open a worktree also depends on the task itself: if the task runs at the same time as other tasks and changes the same files, or another session in the main worktree is changing files it has to touch, recommend one; if changes the task needs aren't committed in the main worktree yet (including those merged back from earlier tasks), don't recommend one, and say why in the question: none of the worktrees opened as described below bring uncommitted changes from the main worktree along. When both apply, don't recommend one: the worktree wouldn't have the changes it needs, so the task couldn't be done there; recommend waiting until the other side finishes. When neither applies, work in place.

When confirming, write the assignment right in the question, for example "`<T>` and `<T>`: sub-agent, in a worktree; `<T>`: you do it, in place. Shall we go with this?", rather than just "Go with the recommendation?".

Dispatching a sub-agent (`spawn_agent`):
- Tell it in the prompt that it's a sub-agent: it has to mark itself with `task assign` when it starts work.
- Tell it in the prompt to read the SKILL.md of `cairn-implement` in full first, then which task to implement. Give the absolute path of the SKILL.md, which is under `.agents/skills/` in the main worktree, in the folder with the same name as the skill. Writing only `$cairn-implement <task>` isn't enough: a sub-agent doesn't load the skill automatically even when the prompt it gets contains it.
- A sub-agent works in the same directory as this session. If it needs a worktree, open one first, then write the worktree's absolute path in the prompt. If you have `create_worktree` (opens a worktree), use it with the current branch as `ref`; without `ref` it starts from the remote's default branch. If you don't, use `git worktree add`, also from the current branch.
- To hand something back to the same sub-agent to carry on with (rework, fix tasks, continued checking), use `followup_task` (has a sub-agent already dispatched carry on).

Opening a new thread (`create_thread`):
- The user choosing this way is an explicit request to open a new thread: open it, without confirming again.
- Tell it only three things: `$cairn-implement <task>`; that the discussion session dispatched it, and when done it asks the user to go back to the original session and say so; the necessary paths. In the CLI, at most 1,000 bytes.
- When it's opened in a worktree, set the starting point to the current branch; if unset, it starts from the default branch. Don't choose `working-tree` (brings along uncommitted changes from the main worktree): when merged back, they would duplicate the ones in the main worktree.
- It doesn't notify this session when it's done: when you open it, tell the user to come back to this session and say so when it's done, and this session then dispatches the verifier.
- When a task it did fails and needs rework, don't send a message to that thread: tell the user which items failed, give a message they can copy as is (the same one used when opening it), and ask them to send it in that thread again. It reads the last round's check record itself and carries on fixing, and when done it again asks the user to come back to this session and say so.

Open later tasks when their turn comes, the way that was decided. If, when its turn comes, another session in the main worktree has started changing files it has to touch, unlike when it was decided: stop and lay out the worktree choice for the user again (wait, open a worktree, work in place); if nothing changed, open it as decided.

If any task chose "the user does it", start your reply with a quote block, one line per task in order, marking which can be opened at the same time; otherwise, don't give one:

```markdown
> **<C> <title> is now in development**
> Open the implementation session with: **`$cairn-implement <task>`**, suggested session name: `[<C> implement <T>] <task title>`
> Open alongside <another T>: **`$cairn-implement <task>`**, suggested session name: `[<C> implement <T>] <task title>`
> Open after <prerequisite T> is done: **`$cairn-implement <task>`**, suggested session name: `[<C> implement <T>] <task title>`
```

For a task opened in a worktree, add at the end of its line "; open it in a worktree, and when done, tell this session, which merges it back".

If cross-card dispatch is chosen: note it in one sentence in "Tech discussion" in `discussion.md`, and tell the user this card can be handed to `$cairn-dispatch <card>`, with the cards to be done together in one command. Dispatching, checking, merging back and fix tasks all happen in that session from then on; this session no longer handles them.

## Dispatching a verifier

Whoever dispatched the implementer also dispatches the verifier. An implementer sub-agent doesn't dispatch one itself: some hosts don't let a sub-agent dispatch sub-agents.

- Dispatch a sub-agent to check with `cairn-verify`, always passing `fork_turns: "none"` to `spawn_agent` (doesn't bring this session's history along): by default it does, and then the side that checks is no longer independent. Don't ask the user separately, and don't open another worktree for it: a newly opened worktree doesn't have the code to check. Tell it only: that it's a sub-agent, to read the SKILL.md of `cairn-verify` in full first (give the absolute path, as above), the task ID, and, for a task done in a worktree, the worktree's path. Don't pass on the implementer's conclusions or hint at where problems might be, so as not to steer it.
- Several fix tasks can go to the same verifier, checked one at a time.
- While another task in the same worktree is still changing code, wait until it stops before dispatching: half-changed code makes tests pass one moment and fail the next.
- For a task the user implemented in their own session, the user also opens the verification: the implementer reminds them to open `$cairn-verify <task>`. If the user comes back to this session and says it's done, this session dispatches the verifier.
