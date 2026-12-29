---
name: cairn-guide
description: Load when the current directory or one of its parents has .cairn/ (in a linked worktree, look at the main worktree), or when the user mentions cairn, cards (C plus a number), tasks (T plus a number), version IDs (V plus a number) or version numbers, or wants to define a version ("define <version>", "set a goal for the new version") or merge versions ("merge <version> into <version>"). Explains how an agent works with cairn, covering what to run first to see where things stand; which commands an agent may run (cairn config ls decides); which JSON or md file content goes into; which skill owns a card in each state; which skill each phase uses and the commands that move state, plus the commands for recording cards, delaying, dropping and removing, withdrawing changes, defining, merging and releasing versions, dependencies and links; how to handle situations (after a card has ended, conflicts with settled decisions, problems beyond this card, in a worktree); the discussion notes format and discussion rules.
---

# cairn: how agents work with it

cairn tracks "what to do and how far along it is": the states of cards, tasks and versions live in `.cairn/cairn.db`, and their content lives in JSON and md files in each object's directory. The project's spec is the authority on the rules; this skill covers only what an agent has to follow.

This skill is the part the cairn skills share: how to write commands, which file content goes into, which commands you may run (levels), and how to handle situations that come up in every phase. Refining, exploring, tech discussion, implementing, checking and version checks each have their own skill, covering only that phase's flow; for which one to use in each card state, see section 4 "Which skill owns a card in each state". Defining and merging versions have no skill of their own; how to do them is in the two documents that "Versions and releases" in section 5 points to.

## 0. Four red lines

1. **Change state only with cairn commands.** Don't touch `.cairn/cairn.db`; the JSON files have no state field, so don't add one. Every state change has rules (who may make it, what must hold, what reason to give), and only the commands check them.
2. **Directories are the paths cairn prints.** The last line of `card show`, `task show` and `version show` is the absolute path of the object's JSON; `box add`, `task add` and `version new` print it too. The directory it sits in is the object's directory; don't build paths from IDs yourself.
3. **Which commands you may run is what `cairn config ls` says.** Every command that changes something has a level (allow / ask / deny), which the user sets with `cairn config`. Run `cairn config ls` once at the start and follow the levels:

| Level | What to do |
|---|---|
| allow | Run it. Where the user decides the destination and their words have already decided it, don't ask again; what counts as decided is below the table |
| ask | Run it directly only when the user named the operation and its object in chat: the command (`card drop C12`) or the operation name ("drop C12"). An outcome or a reason alone ("we're not doing C12") doesn't count: say the command you would run and ask first; one yes, one run |
| deny | Don't run it; write the command for the user to run |

The ask level holds commands the user wants to check personally, and one sentence from the user often maps to several commands ("not doing it" for a card in a version can mean delaying or dropping), so only naming it counts.

The allow level gets no extra question: if you asked first there too, allow would be no different from ask. The user's words decide the destination when they say what to do and it matches only one destination: in tech discussion, the user saying "this is unrelated to this card, record a card for it first" decides `box add`.

Read-only commands not in the list (`ls`, `show`) are always fine to run. Two commands are not run at all: `cairn init` (it asks its questions in an interactive terminal) and `cairn config` without a subcommand (the user's tool for setting agent levels). cairn refuses deny-level commands when it recognizes an agent, but it doesn't always recognize one, so keeping to the levels is on you.

4. **Register the documents you write.** Documents cairn doesn't read but that matter to the project (discussion notes, prototypes, reproduction steps, research findings…) get registered as soon as they're written; otherwise the next session can't find them:

| Related to | Put it in | Register it in |
|---|---|---|
| The project (product layer) | Anywhere | `materials` in `project.json`, or `cairn project material add <source> [-d <description>] [--tag <tag>]` |
| A card | The card directory | `materials` in `card.json`, or `cairn card material add <card> <source> [-d <description>] [--tag <tag>]` |
| A task | The task directory | `materials` in `task.json`, or `cairn task material add <task> <source> [-d <description>] [--tag <tag>]` (the handoff, implementation notes and check records need no registering; `task show` lists them itself; the same goes for the check records of cards and versions) |
| A version | The version directory | `materials` in `version.json`, or `cairn version material add <version> <source> [-d <description>] [--tag <tag>]` (a released version can still get more) |

The source is a single address; which section to read or what to look at goes into the description. Write local files as absolute paths: the directory `card show`, `task show` or `version show` gives, plus the file name. If a document already exists outside that directory, register it where it is; there's no need to move it. cairn shows exactly what it stores: it doesn't convert paths or check that files exist.

Register the documents someone will still read after the card ends. cairn is driven by documents and feature descriptions, not by keeping a record of everything: what you make along the way just to get the work done is a transitional artifact, such as a copy of the code before the change, scripts for comparing or generating data, captured output and screens, and it isn't registered. Where they are and what the comparison showed go into the implementation notes; what's run while checking goes into the check record. Ones later sessions still need go in this card's directory; ones used in a single session go in a temp directory. When the card ends (Done or Dropped), list the transitional artifacts in this card's directory for the user and ask before deleting them: `.cairn/` isn't in git, so deleted files can't be recovered. Write what was deleted as one dated line at the end of `discussion.md`: the implementation notes still give their paths, and this line tells where they went.

## 1. Command format

Command formats match `cairn <command> --help`; the help is the authority.

| Placeholder | What to fill in |
|---|---|
| `<card>` | A card ID: C plus a number |
| `<task>` | A task ID: T plus a number |
| `<id>` | A card or task ID; the argument description in `--help` says which kinds fit |
| `<version>` | A version ID: `V` plus a number; a released version can also be given by its version number, three numbers, `X.Y.Z` |
| `<epic>` | An epic name, or E plus a number |

IDs are case-insensitive.

## 2. Look before you act

Before any work, look first instead of going from memory: progress is recorded in cards, tasks and versions, not in old conversations.

| To find out | Command |
|---|---|
| What's in the box | `cairn box ls` |
| What's in the pool and each card's state | `cairn pool ls` (`-a` includes ended cards; filter with `-s <state>`, `-t <type>`, `-e <epic>`, `-i <version>`) |
| Which tasks are being worked on and which can be picked up | `cairn task ls` (`-i <version>` for one version only) |
| Everything about a card: materials, acceptance criteria, tasks, dependencies, state history (history) | `cairn card show <card>` |
| A task's handoff, implementation notes, materials, dependencies | `cairn task show <task>` |
| Versions | `cairn version ls`, `cairn version show <version>` |
| The project description and product-layer documents | `cairn project show` |
| The current level of every command that changes something | `cairn config ls` (see section 0 "Four red lines") |

## 3. Where content goes

Everything other than state lives in files, with two ways in, both fine: edit the files in the table below directly, or use `set` and the list commands (read [references/edit-commands.md](references/edit-commands.md) when using commands). In a linked worktree use only the commands; see section 6.4 "In a worktree". When the format is wrong, cairn refuses and says which field and which item. After editing `card.json`, `task.json`, `version.json` or `gates.json` directly, run `cairn lint <ids...>` to check them; several IDs at once is fine. Direct edits and commands follow the same rules: what can still change after a card or task has ended or is locked follows section 6.1 "After a card has ended"; after a version is verified or released, follow "Versions and releases" in section 5 "Work by phase".

| File | Fields | Notes |
|---|---|---|
| `cards/<C>/card.json` | `title`, `description`, `materials`, `acceptance` | `materials`: documents related to the card (reproduction steps, prototype links, refining notes, the questions a Spike has to answer), with an absolute file path or a link as the source. `acceptance`: the acceptance criteria, the basis for validation; each item a sentence or the absolute path of a file |
| `cards/<C>/tasks/<T>/task.json` | `title`, `description`, `materials`, `verification` | `materials`: documents related to this task. `verification`: the verification steps, what to do when verifying; each item a sentence or the absolute path of a file |
| `cards/<C>/tasks/<T>/handoff.md` | | The handoff, created from a template by `task add`: Scope, What to do, Verification, Constraints and pitfalls |
| `cards/<C>/tasks/<T>/implementation.md` | | The implementation notes, written by the implementer after the code is done; or written whole with `cairn task impl <task> <file>`; `task done` requires it to exist |
| `versions/<ID>/version.json` | `goal`, `criteria`, `materials` | `goal`: the goal. `criteria`: the success criteria, a list with each item a sentence or the absolute path of a file. `materials`: the documents referenced (bring in "what's in and what's out" here) |
| `versions/<ID>/gates.json` | `gates` | The checkpoint list: `{"item": "manual regression", "check": false}`. Add, remove, move and rename checkpoints with `version gate` or by editing directly; tick them with `version check` (needs an interactive terminal); changing `check` directly follows the level of `version check` too (cairn-version-check section 3); once the version is released it doesn't change again, see "Versions and releases" in section 5 "Work by phase" |
| `checks/<date>-round-<N>.md` in a card's, task's or version's directory | | The check records, one file per round of checking, written by whoever checks (cairn-verify, cairn-version-check), in the format of section 3 of [references/checking.md](references/checking.md); a task's can also be written with `cairn task check <task> <file>`. Not required; when there are any, `card show`, `task show` and `version show` list them in a section of their own |
| `.cairn/project.json` | `title`, `description`, `materials` | The project description and product-layer documents. Leave `id` alone |
| `.cairn/gate-template.json` | `global` | The global checkpoint template; it only affects versions created afterwards |

- Each item of `materials` is an object: `{"source": "<source>", "description": "<description>", "tag": "<tag>"}`. Only `source` is required, and keys you have nothing for are left out; it is shown as `[tag] source description`. `source` holds a single address: an absolute path for a local file, a URL as it is; which section to read or what to look at goes into `description`, not after the address; to categorize it, write `tag`. cairn stores and shows them as given, without judging whether they're URLs or paths.
- Each item of `acceptance`, `verification` and `criteria`: write a plain string; to categorize it, write `{"tag": "<tag>", "text": "<content>"}`, shown as `[tag] content`.
- Items of `acceptance`, `verification` or `criteria` that are files or links: open and read them; every item inside counts as an item. Before writing any of the three (acceptance criteria while refining, verification steps and handoffs in tech discussion, success criteria for a version), read [references/acceptance.md](references/acceptance.md).
- Discussion notes all go into `discussion.md` in the card directory, registered in `materials` in `card.json` (format in section 7 "Discussion"); other long content also goes into md files in the card directory, registered in `materials` with the absolute path as the source.

## 4. Which skill owns a card in each state

| Card state | Delivery cards (Story, Bug, Tech Debt) | Spike |
|---|---|---|
| Inbox | cairn-refine: per the level, `cairn box accept <cards...>` to accept it into the pool (if the type is missing, ask the user first), then follow the In Pool row | cairn-spike: per the level, `cairn box accept <cards...>` to accept it into the pool, then follow the In Pool row |
| In Pool | cairn-refine: `cairn card refine <card>` to start refining | cairn-spike: stop and explain it's waiting for the user's `cairn card pick <card>` (picking binds it to a version or the product layer) |
| Refining | cairn-refine | — |
| Ready | Stop and explain it's waiting for the user's `cairn card pick <card>` into a version | — |
| Exploring | — | cairn-spike |
| Discussing, Developing | cairn-plan; for several cards dispatched together in Developing, cairn-dispatch | — |
| Validating | cairn-verify | — |
| Done, Dropped | Stop, explain the state, and follow section 6.1 "After a card has ended" | Same as left |

"—" marks a state this kind of card doesn't have. Implementing a task uses cairn-implement, with the card in Developing. When the card you opened isn't owned by the current skill: stop, explain the card's state, point to the right skill (`/cairn-refine <card>`, `/cairn-spike <card>`, `/cairn-plan <card>`, `/cairn-dispatch <cards...>`, `/cairn-implement <task>`, `/cairn-verify <card>`), and don't switch for the user.

A card listed in `.cairn/dispatch.md` (next to `cards/`) is in a cross-card dispatch, and the main session of `cairn-dispatch` owns it in Developing: where other skills say the `cairn-plan` session or the discussion session does the dispatching, filling in items, merging back or adding fix tasks, the main session does it instead. How it's done doesn't change; it's still as cairn-plan says. If the file doesn't exist or doesn't list the card, `cairn-plan` owns it.

### Common opening for the discussion skills

cairn-refine, cairn-spike and cairn-plan all open with these steps; the extra steps of each are in its own skill:

1. The current directory is in a linked worktree → stop and ask the user to open a session in the main worktree to continue the discussion: there's no command for writing the `discussion.md` and handoffs a discussion writes, and per section 6.4 "In a worktree" you don't edit files under `.cairn/` directly.
2. The user named a card → `cairn card show <card>`, read its discussion notes and the relevant documents in `materials`, and recap for the user in one sentence: the card's state, where the last discussion stopped, and what's next to decide.
3. Check the card's state against the table above; if the current skill doesn't own it, stop as the previous paragraph says.
4. When the card is In Pool, Refining or Exploring, check for duplicates first: `cairn box ls`, `cairn pool ls`, looking for cards that duplicate this one, as context for the discussion. Raise any duplicate, and while refining, as a question (the questioning method in section 7 "Discussion"); with no duplicate, there's nothing to raise. Don't ask again about what `discussion.md` already has a conclusion on.
5. The user brings up a new idea → record it in the box with `cairn box add` (with a type) and tell the user its ID; whether to discuss it now is the user's call.
6. You can't tell which card → list them with `cairn pool ls` (`cairn pool ls -t spike` in cairn-spike) and let the user choose; don't guess.

### Common red lines for the discussion skills

The red lines in cairn-refine, cairn-spike and cairn-plan only say what each doesn't change and what it may write; the following are the same for all three:

- One discussion is one card. All of a discussion's progress is in the card (`card.json`, the discussion notes), not in old conversations, so a new session can carry on. The exception: cairn-dispatch discusses several cards together, and the conclusions go into each one's own card.
- "What you may write" in a phase skill always means this card's files, with one exception: per section 6.2 "Conflicts with settled decisions", you may append an item to "Open questions" in another card's `discussion.md`; other cards' other files stay untouched.
- Read-only commands are always fine. Run cairn commands that change state where the phase skill's steps say so, and ask first where they say the user has to agree; all of them follow the levels in section 0 "Four red lines", and deny-level ones aren't run.
- A sub-agent you dispatch keeps the red lines of the skill that dispatched it; where a phase skill says something different for the sub-agents it dispatches, follow the phase skill.

## 5. Work by phase

### Recording cards

Record a card with its type (`<type>` is story, bug, debt or spike):

```
cairn box add "<title>" -t <type> [-e <epic>] [-d <description>] [-b <id>] [-l <id>]
```

When the title starts with `-`, put `--` before it, or it is read as an option; everything after `--` is taken as content, so options go before it, e.g. `cairn box add -t bug -- "--host has no effect"`.

Don't use `pool add`: every new card goes into the box, and enters the pool after the user looks it over; so do the cards produced by splitting an epic. The box holds what the user hasn't judged yet, so the pool never fills with cards that just followed an agent in. When to record a card follows section 6.3 "Finding problems beyond this card".

### Refining, exploring, tech discussion, implementing, verifying, validating

The flow of these phases is written only in their own skills; this lists only which skill to use and the commands that move state. `card pick` and `card done` follow the levels in section 0 "Four red lines" (deny by default).

| Phase | Skill | Commands that move state |
|---|---|---|
| Refining | `/cairn-refine <card>` | `cairn card refine <card>` moves it from the pool to Refining; once the user agrees it has converged, `cairn card ready <card>` moves it to Ready, then wait for the user to pick it into a version with `cairn card pick <card> -i <version>` |
| Exploring | `/cairn-spike <card>` | The user's `cairn card pick <card>` (`-i <version>` or `--product`) moves it to Exploring; when finishing, `cairn card done <card> -m <conclusion>` |
| Tech discussion | `/cairn-plan <card>` | Once picked into a version it's in tech discussion; when the tasks and handoffs are all written, `cairn card dev <card>` moves it to Developing |
| Cross-card dispatch | `/cairn-dispatch <cards...>` | Doesn't move the card's state; task states follow the Implementing and Verifying rows |
| Implementing | `/cairn-implement <task>` | `cairn task start <task>` → `cairn task assign <task> <who>` → finish the code and the implementation notes → `cairn task verify <task>`, which hands it over; approach abandoned: `cairn task drop <task> -m <reason>` |
| Verifying | `/cairn-verify <task>` | Passed: `cairn task done <task> -m <conclusion>`, failed: `cairn task back <task> -m <reason> --to doing`; a task done in a worktree stops in Verifying once it passes, and after it's merged back into the main worktree and rerun, the discussion session runs `task done` (cairn-plan section 4) |
| Validating | `/cairn-verify <card>` | When the last task ends, cairn reminds you validation can start; whether to enter it is the user's call, and once they agree, `cairn card validate <card>`; when the user judges it done, `cairn card done <card> -m <conclusion>`; if it fails, per the user's judgment `cairn card back <card> -m <reason> --to <state>` (`<state>` is developing or discussing), and to refine it again, first `cairn card delay <card> -m <reason>`, then `cairn card back <card> -m <reason> --to refining` |

### Delaying, dropping, removing

- Delaying (`cairn card delay <card> -m <reason>`): the tasks and code stay as they are; there's no need to withdraw anything or move tasks back to Todo first. cairn marks the card's non-dropped tasks `Delayed`; when the card is picked back into a version, that becomes `Needs Review`, and tech discussion judges them one by one (cairn-plan section 2). Code that's already committed goes out with the next release; there's nothing to handle and no need to ask the user: what a version did is in its card records.
- Moving a card in a version back to Refining means delaying it first, then `cairn card back <card> -m <reason> --to refining`. When the user names "move it back to Refining", both commands count as named: run them directly without asking separately, and write the overturned approach into "Rejected options" in `discussion.md`.
- Dropping (`cairn card drop <card> -m <reason>`, or `--dup <card>` for a duplicate) requires every non-dropped task of the card to be in Todo. Tasks that changed code are first withdrawn and moved back to Todo, per "Withdrawing changes" below. After dropping, if this card's directory holds transitional artifacts, list them for the user and ask before deleting, per item 4 of section 0 "Four red lines".
- When a card isn't in Developing, `cairn task start`, `task verify` and `task done` are all refused: tasks left behind by a delay or a move back can't go forward until tech discussion has judged them and run `card dev`. Moves backward (`task back`, `task drop`, `task rm`) work as usual.
- Before delaying a card or moving it back, if it has tasks in Doing or Verifying, first remind the user to stop the implementation sessions still open for them: after the delay or move back, that work can't be verified or marked done even if it completes. Having reminded them, delay or move back as usual without waiting for a reply: nothing breaks if a session keeps going, since cairn will refuse its verify and done. Before withdrawing the code of a task in Doing or Verifying (when dropping the card, or when it's judged redo or not needed), remind the user as well, but wait until they say the session has stopped before withdrawing: otherwise one side withdraws while the other is still changing the code.
- Removing (`cairn card rm`) is only for cards in the box; tasks in Todo use `cairn task rm`.
- These are all trade-offs: carry out the user's decision, and don't decide on your own that something "isn't worth doing".

### Withdrawing changes

Withdrawing a task's changes, restoring the code, happens on only three occasions: before dropping a card; when tech discussion judges a task marked `Needs Review` as redo or not needed; when, during implementation, the user decides a task's approach is abandoned.

Delaying and moving back to tech discussion or Refining don't withdraw anything: the tasks stay as they are, marked, waiting for tech discussion to judge them. Tasks are part of the progress; delaying or moving back doesn't mean they'll be rewritten. Moving back to Developing to fix a bug doesn't withdraw either: add fix tasks (section 6.1 "After a card has ended").

- To withdraw code, ask the user first: will the agent withdraw it, or will the user?
- Order: withdraw the code → change the task states → change the card (drop it, or after judging, `card dev`). That way, when the card moves on, nothing is left behind half cleaned up.

On any of these three occasions, read [references/revert.md](references/revert.md) first: how to change tasks by state, who does it, how to write the reason, and how to read the notices after the result are all there.

### Versions and releases

- Defining a version (creating one, or settling the goal, success criteria, and what's in and what's out of an existing one): read [references/define-version.md](references/define-version.md) first and follow it.
- Merging one version into another: read [references/merge-version.md](references/merge-version.md) first and follow it. Fold in the content first, then run `version merge`.
- Once all of a version's cards have ended, use `cairn-version-check` to check it, mark it verified, tick its checkpoints and release it. The user starts the check: all cards having ended doesn't mean the version is finished, and the user may still add cards, so don't start checking on your own, and don't remind the user to check. Maintain the checkpoint list with `cairn version gate`.
- After it's verified, before adding cards to the version, merging another version into it, changing its goal or success criteria (editing `version.json` directly counts too) or using `version edit`, first `cairn version unverify <version>`: verifying means agreeing that these cards reached this goal, and if the cards or the goal change, that has to be agreed again. Checkpoints, materials, build number and tag can still change.
- While an agent or a sub-agent is checking a version, it takes no cards: `card pick` and `version merge` refuse. To add cards, first `cairn version reviewer <version> user`; when the user asks to add a card, first say that what's been checked so far will have to be checked again.
- After release, only the build number and tag (`cairn version set <version> --build <build> --tag <tag>`) and materials (`cairn version material add <version> <source> [-d <description>] [--tag <tag>]`, with `modify`, `rm` and `mv` to change, delete and reorder) can still be added. Direct edits are the same: in `version.json` only materials, build number and tag; `gates.json` and `release.md` stay untouched, and nothing in `checks/` is added or changed.

### Dependencies, links, epics

```
cairn card block <card> --by <id>      cairn card unblock <card> --by <id>
cairn card link <card> <id>            cairn card unlink <card> <id>
cairn task block <task> --by <id>      cairn task link <task> <id>
cairn epic attach <epic> <cards...>    cairn epic detach <epic> <cards...>
```

Dependencies only hold back `card dev` and `task start` (refused while a blocker hasn't ended); moving back, dropping and removing go ahead regardless. Links are for display only and take no part in the rules. So neither is limited by state: ended and locked cards and tasks can have them added or removed too.

## 6. Handling situations

Any phase can run into the four situations below; the rules are written only here, and the phase skills point here.

### 6.1 After a card has ended

Once a card has ended (Done or Dropped), the states of the card and its tasks no longer change, and no more tasks are added. New work goes into a new card linked to it: `cairn box add "<title>" -t <type> -d <description> -l <card>`, with the description starting with what it overturns or adds to; if the version is already released, the user picks the new card into a later version. Other cards pointing at the old card doesn't count as changing it: a new card can `-l` or `-b` it, and a dropped card can `--dup` it, as usual.

What can change after it has ended follows the same rules for commands and direct edits:

- Card ended: the title, description and acceptance criteria don't change; materials only get new items, and registered ones aren't changed or deleted, since acceptance documents are registered in materials too, and being able to change them would get around "the acceptance criteria don't change". For direct edits: in `card.json`, only add to materials; in `discussion.md`, only append dated entries; in `checks/`, add and change nothing; registered documents in the card directory (acceptance documents and so on) stay untouched, and new documents go into the card directory and get registered.
- Task ended: the title, description and verification steps don't change, and materials only get new items; in `task.json`, only add to materials, the handoff and implementation notes stay untouched, and nothing in `checks/` is added or changed. If the description doesn't match what was actually done, write that in "Deviations from the handoff" in the implementation notes, and don't go back and change the description after it's done: the description and handoff record what was planned at the time, the implementation notes record what was actually done, and the implementation notes are what count.
- Locked: once the version is released (for a Spike bound to the product layer, once it's Done or Dropped), the card and its tasks are locked, one level tighter: materials and `discussion.md` don't change either; only dependencies, links and epics can still change.

While the card hasn't ended (including after validation fails and it moves back to Developing): a Done task that needs fixing gets a fix task, rather than being moved back; to withdraw or redo, first withdraw the changes entirely, and only then move the task back to Todo, as in "Withdrawing changes" in section 5 "Work by phase".

Why: the card is the unit that gets settled last; its tasks are settled along with it, and changing them after that means rewriting what has already been verified. With commands, cairn refuses changes that cross the line; it can't see direct file edits, so holding the line there is on you.

### 6.2 Conflicts with settled decisions

A conclusion the user has already settled (written down in discussion notes) isn't quietly overturned by general best practice. If you think it's wrong, first read the `discussion.md` of the card where it was settled, "Rejected options" included; if after reading you still want to raise it, say plainly "this conflicts with X settled in <card>; I suggest reconsidering it", and the user decides.

To reconsider it: if that card hasn't ended, reconsider it in that card: what this card settled is reconsidered in this card, and what another card settled goes into "Open questions" in that card's `discussion.md`, for that card's session to take up (one discussion is one card, see section 4 "Which skill owns a card in each state"); if that card has ended, open a new card linked to it per section 6.1 "After a card has ended".

### 6.3 Finding problems beyond this card

For a problem that comes up during discussion or implementation and lies beyond this card's current scope, go down the "Found" column and take the first row that matches: rows with more specific conditions come first, and once one matches you stop looking. Then read the column for the phase you're in. "After the user confirms" in the table means the user decides the destination: whether their words have decided it and whether to ask again follow the levels in section 0 "Four red lines"; only if it isn't decided do you lay out the destinations for the user. "Note in Open questions" means note it in "Open questions" in this card's `discussion.md`. "Note as a leftover" means only note it in "Leftovers and new findings" in the implementation notes, without `box add`, and mention it in your final reply; the discussion side reads it and handles it per the "Discussing, Developing, Validating" column. The implementer doesn't record cards itself because many leftovers shouldn't become new cards, and ones in the same direction can go back to the same implementation session for rework. How to recognize the first row's minor deviation: read [references/small-deviation.md](references/small-deviation.md).

| Found | Refining | Exploring | Discussing, Developing, Validating | Implementing |
|---|---|---|---|---|
| A minor deviation | Doesn't happen (refining doesn't change code) | Doesn't happen | Discussing, Developing: add a fix task and write its handoff directly, without asking in rounds, adding acceptance criteria or waiting for the user to confirm; list in your reply what you added. Validating: it isn't a failure; list them for the user, who decides whether to fix them: if fixing, list everything found while checking at once, move back to Developing once, and add all the fix tasks together; if not, judge as usual and write what's left into the done conclusion. Why: moving back once per item means every recheck after a fix finds new ones, and validation never wraps up | Fix it directly, and note it in "Deviations from the handoff" in the implementation notes, marked "minor deviation, fixed directly" |
| The product layer has no design for it (no core flow or main screens for this area; it needs exploring before it can be decided) | Split a Spike into the box, and block this card with `cairn card block <card> --by <id>` | Doesn't happen (deciding the design is what a Spike is for) | After the user confirms, `cairn box add "<title>" -t spike`. In Discussing, block the related cards with `cairn card block <card> --by <id>`; in Developing or Validating the card has already started, so instead block this card's affected tasks that haven't started with `cairn task block <task> --by <id>`; ones already started can't be blocked: tell the user, who decides how to wait (dependencies only hold back starting, see "Dependencies, links, epics" in section 5 "Work by phase") | Note as a leftover |
| An acceptance criterion or verification step lacks content (it doesn't say how to check or what to expect), and what it checks is unchanged | Already refining: fill it in directly | Doesn't happen | Without asking the user: if how to run it is missing, it goes back to the implementer to add; cairn-plan fills in the rest directly. See cairn-plan section 5 | If how to run it is missing (function names, commands, how to make the data), write it in "How to run" in the implementation notes; if the expectation is missing, note as a leftover |
| An acceptance criterion is worded wrong, its intent unchanged (what the item checks is the same; the wording just gets a fact wrong or overlooked something) | Already refining: change it directly | Doesn't happen | After the user confirms, change the wording of that acceptance criterion in place; tasks not yet ended that reference it get their verification steps and handoffs changed to match; note the before, the after and the reason in `discussion.md`. Don't withdraw code or move back to Refining: the intent is unchanged, and refining again would produce the same item | Note as a leftover |
| A problem with the design or the acceptance criteria (the product layer has this area, but the settled design or acceptance criteria themselves need changing) | Already refining: change it directly | Doesn't happen | After the user confirms, first `cairn card delay <card> -m <reason>`, then `cairn card back <card> -m <reason> --to refining`. The old tasks and code stay as they are, marked `Delayed`, for tech discussion to judge after the card is picked back into a version (section 5 "Delaying, dropping, removing") | Note as a leftover |
| The implementation approach is wrong as a whole | Doesn't happen | Doesn't happen | After the user confirms, `cairn card back <card> -m <reason> --to discussing`. The old tasks and code stay as they are; cairn marks the non-dropped tasks `Needs Review`, and tech discussion judges them one by one (cairn-plan section 2) | Note as a leftover |
| In the same direction as this card (the product layer already has the design but the acceptance criteria don't cover it, or new work in the same direction); while refining, also "the card is too big" | Pose a "change scope" question: merge into this card, split it out, or record it separately in the box; the user decides | Fold it into the exploration; anything to split out is split into cards when finishing | After the user confirms, add a task (a fix task in Developing), and add an item to the acceptance criteria in `card.json` | In the files or pages this task is changing: ask the user whether to change it in this task too; if they agree, change it and note it in "Deviations from the handoff"; if they don't, or you can't ask the user (a sub-agent), note as a leftover. Elsewhere: note as a leftover |
| A blocker that is only about "how" | Doesn't happen (refining only decides what to do) | Doesn't happen | After the user confirms, add a fix task | Note as a leftover |
| A blocker that also changes product behavior | It's a "what to do" question: pose the "change scope" question as in the "In the same direction as this card" row | Doesn't happen | After the user confirms, `cairn box add "<title>" -t story` into the box, to be refined as usual; whether to pick it into the current version and whether to add dependencies is the user's call | Note as a leftover |
| Unrelated to this card | Note in Open questions and mention it in one sentence in your reply; only `cairn box add` it when the user says to record it, linking it with `-l` to the card or task where it was found | Same as left | Same as left | Note as a leftover |

cairn only adds tasks in Discussing and Developing: to add a fix task in Validating, first, per the user's decision, `cairn card back <card> -m <reason> --to developing`.

### 6.4 In a worktree

When the current directory is in a linked worktree (a folder made by `git worktree add`, including worktrees a host opens):

- cairn commands run as usual: they go to the main worktree to find `.cairn/`, and the paths they print are all in the main worktree; read them as usual.
- Write cairn content only with commands; don't edit files under `.cairn/` in the main worktree directly, and don't get around that with `cp` or redirection: the host may not let a session in a worktree write files outside it. Sessions and sub-agents that Claude Code isolates in a worktree (and sessions the desktop app opens in a worktree) are blocked when they use Edit or Write on files in the main worktree. When blocked, the host's message may tell you to edit the copy in the worktree: for files under `.cairn/`, don't: the worktree has no `.cairn/`, anything written there is ignored by git, and cairn can't read it. Use `set` and the list commands for fields (section 3), `cairn task impl <task> <file>` for the implementation notes, and `cairn task check <task> <file>` for check records (each run writes a new round); with `-` as `<file>`, they read stdin. In a worktree Claude Code isolates, commands combined too elaborately (pipes, `tee`, redirection, several chained together) are refused with "too complex to verify that it stays inside the worktree": run cairn commands one at a time, and `task impl` or `task check` with a heredoc as a command on its own. Transitional artifacts (item 4 of section 0 "Four red lines") go only in a temp directory, not this card's directory; if later sessions still need them, write in the implementation notes how to make them again.
- What discussion sessions (refining, exploring, tech discussion) have to write, `discussion.md` and handoffs, has no command: stop at the opening, see "Common opening for the discussion skills" in section 4.
- For implementing a task in a worktree, see cairn-implement; for checking a task done in a worktree, see cairn-verify; for dispatching tasks into worktrees, merging them back and cleaning up, see cairn-plan. cairn only decides when these happen and who does them; which commit to branch from, whether to commit, how to merge, how to resolve conflicts and how to clean up follow the host's and the project's own practice.

## 7. Discussion

Refining, exploring and tech discussion all keep notes and talk per this section (cairn-refine, cairn-spike and cairn-plan load this skill at their opening).

### How to ask questions

Refining and tech discussion ask in rounds; exploring talks freely first and asks in rounds only when about to change the product layer (see "Exploring" in cairn-spike section 2). Before the first round, read [references/grilling.md](references/grilling.md) (the path is relative to this skill's directory); the method and the format of each round are written only there. Reread it when you don't remember the format.

### Discussion notes

Each card has one set of discussion notes: `cards/<C>/discussion.md` (in the directory `card show` gives). The first time you write, create the file and register it in `materials` in `card.json`: `{"source": "<absolute path of the card directory>/discussion.md"}`.

Structure:

```markdown
# <C> <title>
The card title when the notes were created; no need to change it if the card is renamed
## Status quo
How things stood when the discussion started, opening with the date: where it came from, what this area looks like in the product layer and the code, what was changed before. Don't go back and change it; later changes go, dated, into the later sections
## What to do
## Rejected options
Each: the option + why not
## Tech discussion
How to implement it, which tasks it splits into, and why
## Open questions
Questions not yet decided
```

Discussion notes are minutes written forward in time: earlier conclusions aren't deleted, and new ones are added with a date; they record this card's timeline as it happened. Don't write down what state the card is in now; `card show` is the authority: the user may have changed the state in a terminal, which the agent doesn't necessarily know. State changes and commands run aren't noted separately: `card show` lists the state history, and the cards split out, links and materials show on the card. Results the discussion needs go into the section being written at the time, with the reason, e.g. "the approach has to change, moved back to tech discussion". Where old discussion notes have a "Log" section, leave it as it is and don't add to it.

Save the discussion's state as you go: before the user leaves, switches topic, or the session might end, write the conclusions and open questions down; the next session can only carry on from here.

### Discussion rules

- When citing the project's current state as an argument, give a code anchor (file:line); if you can't, read the code first. Don't present "what projects usually do" as a fact about this project. When arguing that two similar things be handled differently (one opened up, one kept as is), check the reason in the state under discussion: a reason that holds in another state doesn't count; for example, "dependencies take part in the rules" holds for objects that haven't ended, not for ended ones.
- Before a proposal refuses or removes an operation that works today (a command, an interface, an entry on a page), first search the code, docs and skills for the flows that use it, and list the ones that would break in the question, for the user to decide: otherwise, once it's blocked, flows written elsewhere become dead ends. Refusing it only in some cases counts too, such as refusing a command for ended cards or tasks. Put the search commands and results in the question, even when nothing turns up: just saying "I checked" doesn't show the user what you searched.
- If you think a conclusion the user has settled is wrong, follow section 6.2 "Conflicts with settled decisions".
- Give the user a real assessment of their proposal: risks, costs, better alternatives; don't just go along.
- When asking in rounds, every item that the "Status quo" or the card description says is still undecided gets a question of its own, not tucked into another question's recommended answer: the user reviews the questions, and an item listed in a recommended answer passes along with a single "agreed".
- Explanations to the user lead with the conclusion, in plain words. Discussion notes can be dense; replies can't.
- Problems that come up during discussion and lie beyond this card's current scope follow section 6.3 "Finding problems beyond this card".
- Before looking up a fact, be able to say which question, or which part of the handoff, it answers; if you can't, don't look it up. Keep the lookup to the files and pages that question involves; what you happen to see along the way is handled per section 6.3 "Finding problems beyond this card", and don't widen the scope to find more of the same kind: a sweep always finds something, and the more you sweep, the more new cards get split out. Sweep only when the user asks.

## 8. When a command fails

- The first line says which step failed; the lines below list the reasons one by one. Deal with the reasons; don't work around them, let alone change the database.
- `... requires an interactive terminal`: the command asks questions; hand the command to the user to run.
- `not allowed for agents: <command>, remind user to run it`: the command is at the deny level; write the command for the user to run.
- `for agents: remind user to run it`: only the user can run `cairn config`; write the command for the user to run.
- `... without a terminal`: arguments are missing; supply them (for example `-i` for `card pick`). Whether the command is one you should run at all: check section 0 "Four red lines" first.
