# Deciding how tasks are implemented

After `card dev`, ask the user only once, in one question covering all of this card's tasks:
- How each is implemented, one of two per task: "the user does it" (the user writes the code, or opens another session with `cairn-implement`; this session doesn't write code, so don't list that as an option); this session dispatches a sub-agent. State in the question: once it's done, another sub-agent checks it, not the one that wrote the code.
- Cross-card dispatch: hand the whole card to `cairn-dispatch`, which puts it in order with other cards and dispatches them together. If this is chosen, none of the other items here need deciding, and this session doesn't dispatch.
- Whether to open a worktree: one choice per task, paired with the way chosen above; both ways can run in a worktree. For a sub-agent, this session opens it first, see "A sub-agent in a worktree" below; for "the user does it", the quote block reminds the user to open it in a worktree. State in the question: agreeing to a worktree means agreeing to merge it back into the main worktree when done and to clear the worktree (cairn-plan section 4), with no step-by-step questions afterwards.
- The order: which run in parallel and which in sequence; tasks that would interfere with each other's tests in parallel in the same worktree get an order. Skip this item when there's only one task

Give the recommended way and order for each task; the user confirms or changes them in one go.

Ask with `ask_user_question` (shows options for the user to choose from), not as a text question in the reply; if the host asks for decisions to be put as a question at the end of the reply, still use the dialog for this one. If the user skips this question, it counts as not answered: stop, don't dispatch, and don't go by the recommendation.
- Each option is a complete assignment: who does each task, whether it gets a worktree, and the order. Put the recommended one first.
- Both ways and cross-card dispatch must appear among the options. When there are too many tasks to list every combination, say in the question that the user can write other combinations themselves.
- Put reasons and constraints in the question and the option descriptions, not only in the reply: the user may not see the reply while the dialog is open.

Recommendations look only at the task itself: the nature of the change, whether the user needs to do something by hand (installing software, running deny-level commands), whether it changes the same files as other tasks; preferences the user stated in the discussion count too. Don't use guesses about the user's habits as reasons. If the user said this card is to be done together with others, or `.cairn/dispatch.md` already exists, recommend cross-card dispatch.

Whether to open a worktree also depends on the task itself: if the task runs at the same time as other tasks and changes the same files, or another session in the main worktree is changing files it has to touch, recommend one; if changes the task needs aren't committed in the main worktree yet (including those merged back from earlier tasks), don't recommend one, and say why in the question: neither `git worktree add` nor "New worktree" brings uncommitted changes from the main worktree along. When both apply, don't recommend one: the worktree wouldn't have the changes it needs, so the task couldn't be done there; recommend waiting until the other side finishes. When neither applies, work in place.

When confirming, write the assignment right in the question, for example "`<T>` and `<T>`: sub-agent, in a worktree; `<T>`: you do it, in place. Shall we go with this?", rather than just "Go with the recommendation?".

Dispatching a sub-agent:
- Use `subagent` (dispatches a sub-agent that starts blank), not `subagent_fork` (dispatches a sub-agent that brings this session's history along).
- Tell it three things in the prompt: that it's a sub-agent and has to mark itself with `task assign` when it starts work; to load `cairn-implement` with the `skill` tool first; the task ID. Writing only `/cairn-implement <task>` doesn't load the skill: dsh only recognizes it in messages the user sends themselves.
- Once it's dispatched, end this turn if there's nothing else to do, and don't poll: when it's done, it wakes this session by itself.
- To hand something back to the same sub-agent to carry on with (rework, fix tasks, continued checking), use `send_message` (sends a message to a sub-agent already dispatched; it carries on even if it had stopped).
- A sub-agent can't dispatch sub-agents or ask the user: it writes what's undecided in its report, and this session asks.
- At most 8 at the same time; beyond that, dispatching fails with an error instead of queueing: wait for a free slot before dispatching more. See how many are taken with `list_agents` (lists the sub-agents and the slots).

A sub-agent in a worktree:
1. This session opens the worktree first, then dispatches. Run `git worktree add .agents/worktrees/<task>` in the root of the code repository; it starts from the latest commit of the current branch, and the new branch has the same name as the task ID.
2. Have git ignore `.agents/worktrees/`: if it doesn't yet, add a line to `.git/info/exclude`. That only takes effect on this machine; don't change the project's `.gitignore`.
3. `subagent` can't specify a directory, so the sub-agent's current directory is still the main worktree. So also write the worktree's absolute path in the prompt, and require: every command is run with `workdir` (the parameter for which directory a command runs in) set to this path; files are read and written by absolute paths under this path. If this is left out, it changes the main worktree instead.
4. Don't use `enter_worktree` (the tool for entering a worktree) in this session: it switches the directory of the whole session.

Open later tasks when their turn comes, the way that was decided. If, when its turn comes, another session in the main worktree has started changing files it has to touch, unlike when it was decided: stop and lay out the worktree choice for the user again (wait, open a worktree, work in place); if nothing changed, open it as decided.

If any task chose "the user does it", start your reply with a quote block, one line per task in order, marking which can be opened at the same time; otherwise, don't give one:

```markdown
> **<C> <title> is now in development**
> Open the implementation session with: **`/cairn-implement <task>`**, suggested session name: `[<C> implement <T>] <task title>`
> Open alongside <another T>: **`/cairn-implement <task>`**, suggested session name: `[<C> implement <T>] <task title>`
> Open after <prerequisite T> is done: **`/cairn-implement <task>`**, suggested session name: `[<C> implement <T>] <task title>`
```

For a task opened in a worktree, add at the end of its line `; open it in a worktree: first enable "Change requests & worktrees" on the Plugins page, then check "New worktree" in the new session. When done, tell this session, which dispatches a sub-agent to check it and merges it back`.

If cross-card dispatch is chosen: note it in one sentence in "Tech discussion" in `discussion.md`, and tell the user this card can be handed to `/cairn-dispatch <card>`, with the cards to be done together in one command. Dispatching, checking, merging back and fix tasks all happen in that session from then on; this session no longer handles them.

## Dispatching a verifier

Whoever dispatched the implementer also dispatches the verifier. An implementer sub-agent doesn't dispatch one itself: a sub-agent can't dispatch sub-agents.

- Dispatch a sub-agent to check with `cairn-verify`, using `subagent`, never `subagent_fork`: with this session's history along, the side that checks is no longer independent. Don't ask the user separately, and don't open another worktree for it: a newly opened worktree doesn't have the code to check. Tell it only: that it's a sub-agent, to load `cairn-verify` with the `skill` tool first, the task ID, and, for a task done in a worktree, the worktree's absolute path and the requirements in step 3 above. Don't pass on the implementer's conclusions or hint at where problems might be, so as not to steer it.
- Several fix tasks can go to the same verifier, checked one at a time.
- While another task in the same worktree is still changing code, wait until it stops before dispatching: half-changed code makes tests pass one moment and fail the next.
- For a task the user implemented in their own session in the main worktree, the user also opens the verification: the implementer reminds them to open `/cairn-verify <task>`. If the user comes back to this session and says it's done, this session dispatches the verifier.
- For a task the user implemented in their own session in a worktree, this session dispatches the verifier: the implementer asks the user to come back to this session and say so. A sub-agent dispatched over there can't run cairn commands; for why, see cairn-implement section 6 "Hand it over".
