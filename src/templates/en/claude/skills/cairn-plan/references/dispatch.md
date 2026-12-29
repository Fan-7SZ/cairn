# Deciding how tasks are implemented

After `card dev`, ask the user only once, in one question covering all of this card's tasks:
- How each is implemented, one of three per task: "you do it" (write it yourself, or open a session with `cairn-implement`); this session dispatches a sub-agent; this session opens a sub-session (list it only when the host can open sessions the user can see). State in the question: once it's done, another sub-agent checks it, not the one that wrote the code.
- Cross-card dispatch: hand the whole card to `cairn-dispatch`, which puts it in order with other cards and dispatches them together. If this is chosen, none of the other items here need deciding, and this session doesn't dispatch.
- Whether to open a worktree: one choice per task, paired with the way chosen above; all three ways can run in a worktree; don't list it if the host can't open one. A sub-agent is opened with the isolation parameter, a sub-session with the worktree switch turned on, and for "you do it" the quote block reminds the user to open it in a worktree. State in the question: agreeing to a worktree means agreeing to merge it back into the main worktree when done (cairn-plan section 4), with no step-by-step questions afterwards.
- The order: which run in parallel and which in sequence; tasks that would interfere with each other's tests in parallel in the same worktree get an order. Skip this item when there's only one task

Give the recommended way and order for each task; the user confirms or changes them in one go.

Ask with `AskUserQuestion`, not as a text question in the reply; if the host asks for decisions to be put as a question at the end of the reply, still use the dialog for this one.
- Each option is a complete assignment: who does each task, whether it gets a worktree, and the order. Put the recommended one first.
- All three ways and cross-card dispatch must appear among the options (one fewer when the host can't open sub-sessions). When there are too many tasks to list every combination, say in the question that other combinations can be written under "Other".
- Put reasons and constraints in the question and the option descriptions, not only in the reply: the user may not see the reply while the dialog is open.

Recommendations look only at the task itself: the nature of the change, whether the user needs to do something by hand (installing software, running deny-level commands), whether it changes the same files as other tasks; preferences the user stated in the discussion count too. Don't use guesses about the user's habits as reasons. If the user said this card is to be done together with others, or `.cairn/dispatch.md` already exists, recommend cross-card dispatch.

Whether to open a worktree also depends on the task itself: if the task runs at the same time as other tasks and changes the same files, or another session in the main worktree is changing files it has to touch, recommend one; if changes the task needs aren't committed in the main worktree yet (including those merged back from earlier tasks) and the host can't bring them along when opening a worktree, don't recommend one, and say why in the question. Neither Claude Code nor the desktop app brings uncommitted changes from the main worktree into a worktree it opens. When both apply, don't recommend one: the worktree wouldn't have the changes it needs, so the task couldn't be done there; recommend waiting until the other side finishes. When neither applies, work in place.

When confirming, write the assignment right in the question, for example "`<T>` and `<T>`: sub-agent, in a worktree; `<T>`: you do it, in place. Shall we go with this?", rather than just "Go with the recommendation?".

Open sub-sessions as the user already decided: when the host offers "ask the user first" and "open directly", choose open directly. Some hosts don't allow opening a session in a turn the user didn't trigger (such as one woken by a sub-agent's or sub-session's report), and can only offer a session card for the user to click open: then just offer the card, without confirming again. When asking, tell the user which tasks will need a card clicked when their turn comes.

When you dispatch a sub-agent, tell it in the prompt that it's a sub-agent: it has to mark itself with `task assign` when it starts work.

Open later tasks when their turn comes, the way that was decided. If, when its turn comes, another session in the main worktree has started changing files it has to touch, unlike when it was decided: stop and lay out the worktree choice for the user again (wait, open a worktree, work in place); if nothing changed, open it as decided.

If any task chose "you do it", start your reply with a quote block, one line per task in order, marking which can be opened at the same time; otherwise, don't give one:

```markdown
> **<C> <title> is now in development**
> Open the implementation session with: **`/cairn-implement <task>`**, suggested session name: `[<C> implement <T>] <task title>`
> Open alongside <another T>: **`/cairn-implement <task>`**, suggested session name: `[<C> implement <T>] <task title>`
> Open after <prerequisite T> is done: **`/cairn-implement <task>`**, suggested session name: `[<C> implement <T>] <task title>`
```

For a task opened in a worktree, add at the end of its line "; open it in a worktree, and when done, tell this session, which merges it back".

If cross-card dispatch is chosen: note it in one sentence in "Tech discussion" in `discussion.md`, and tell the user this card can be handed to `/cairn-dispatch <card>`, with the cards to be done together in one command. Dispatching, checking, merging back and fix tasks all happen in that session from then on; this session no longer handles them.

## Dispatching a verifier

Whoever dispatched the implementer also dispatches the verifier. An implementer sub-agent doesn't dispatch one itself: some hosts don't let a sub-agent dispatch sub-agents.

- Dispatch a sub-agent to check with `cairn-verify`, without asking the user separately and without opening another worktree for it: a newly opened worktree doesn't have the code to check. Tell it only: that it's a sub-agent, the task ID, and, for a task done in a worktree, the worktree's path. Don't pass on the implementer's conclusions or hint at where problems might be, so as not to steer it.
- Several fix tasks can go to the same verifier, checked one at a time.
- While another task in the same worktree is still changing code, wait until it stops before dispatching: half-changed code makes tests pass one moment and fail the next.
- For a task the user implemented in their own session, the user also opens the verification: the implementer reminds them to open `/cairn-verify <task>`. If the user comes back to this session and says it's done, this session dispatches the verifier.
