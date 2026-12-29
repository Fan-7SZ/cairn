# Checking item by item

`cairn-verify` checking tasks and cards, and `cairn-version-check` checking versions, both follow this.

## 1. Go through the items first

Read all the items before doing anything, opening the ones that are files or links; for how the items inside count, see section 4 of acceptance.md in the same directory. Sort them into three piles:

- Ones you can do as written.
- Ones for the user: those tagged `[user]` were meant for the user when they were written; those without the tag that an agent can't do (a real device, how something feels or looks in a real terminal, whether a text reads smoothly) count too. What a terminal or a web page shows isn't one of these: check it yourself when tmux or a headless browser can show it. List them and ask the user once: which ones they'll look at themselves, and which they hand to you. Do the ones handed to you; write "left to the user" for the ones they didn't mention, and for the ones handed to you that you can't do after all. If you're a sub-agent and can't ask the user, write "left to the user" for all of them and list them in your report, for the session that dispatched you to ask. The tag doesn't change with who ends up checking: it records the original plan.
- Ones that lack content: you can't tell how to check them without reading the code, or they don't say what to expect. When checking a task or a card, read the item together with "How to run" in the implementation notes; it only lacks content if you still can't tell how to check it. Needing the source code to know how to make the data or how to call something counts as lacking content too. For example, "`foo` is gone" without saying where to search or how. List them all at once and send them back to be filled in, and don't start checking until they are. Don't guess by reading the code: a guessed expectation follows what the code does now, so checking against it checks nothing. An item that can be read two ways, with different verdicts, lacks content too; don't pick one yourself. If you only notice partway through, carry on with the others and leave this one until it's filled in.

## 2. Check item by item

- Treat it as a black box: do what the item says and compare what you see with the expectation. Until every item has been checked, don't read the source code, the handoff or the discussion notes. Checking is only finished once this round's check record is written; when you've done every item but the record isn't written yet, don't read them either, so that they don't change how you write the results. The content of a diff (`git diff`, `git show`, `git log -p`) counts as source code too; output that only lists file names (`git status`, `git diff --stat`) doesn't. Files an item names for you to look at are fine to read. Items that give the command and the expectation themselves, such as "run `grep -rn foo src/`, no results", are run as written. For which files to open when checking a task or a card, and which sections of the implementation notes to read, see cairn-verify section 1.
- "How to run" in the implementation notes only tells you how to run things; the expectation comes from the item. If it states an expectation or a result, don't judge by it: whoever wrote the code wrote it, and easily describes what the code does now.
- If you've already read something you shouldn't have, carry on without starting over, write in the check record what you read, and judge the results only by the actual output. What you read for other work before the check started (this session wrote the handoff, say) doesn't count and needn't be written down.
- When this isn't the first check, look at the last round in `checks/` before you start: which round it is, and which items failed or weren't checked. For items marked "carried over from round <N>", see that round for the result. A round the user wrote may not follow the format in section 3: read it, take the results you can make out, and treat the rest as not checked.
- Actually do every item; don't judge it passed by inference. If the project has a testing or acceptance skill installed, how to run things follows it.
- If one fails, still finish the rest: list everything at once, so the work doesn't go back and forth.
- An item whose wording has a small flaw, but where you can tell what it checks and it's met, passes: write in the evidence how you actually checked it, and list it in your report so the item can be fixed afterwards. An item that gives the command and the expectation, and whose result differs from the expectation, has failed; that isn't a small flaw in the wording. The exception is a minor deviation found while checking a card, which follows cairn-verify section 3. If you can't tell what it checks, send it back per section 1.
- For a failed item, write what was expected and what actually happened, and don't look for the cause; that's the implementer's job. When you can't tell whether this change caused it or it was already like that, you can run the same thing on the version before the change to compare, and look at older versions of documents, without reading the source code. When checking a task, mark the ones already written in "Deviations from the handoff" or "Leftovers and new findings" as "known deviation".

## 3. Write the check record

Write a new file for each round of checking, at the path printed by `cairn task verify <task>`, `cairn card validate <card>` or `cairn version review <version>`: it's in `checks/` in the object's directory, with the date and round already filled in; create `checks/` if it isn't there yet. It isn't registered in `materials`. When checking a task in a linked worktree, write it with `cairn task check <task> <file>`, which picks the file name.

Once it's written, take a look first: the file is there and its content is this round's. Only then run the command that completes the work or moves it back, on its own; this goes for tasks, cards and versions alike (for a version it's `cairn version verify <version>`). Don't put it in the same command as writing the record: when the first step fails, the next one still runs, and the work ends up done with no check record.

```markdown
# Round <N> (<date>, <who checked>)

| Item | Result | Evidence |
|---|---|---|
| 1 | passed | What you ran, what you saw |
| 2 | failed | What was expected, what actually happened |
| 3 | passed (seen by the user) | What the user said |
| 4 | passed (checked by the agent, meant for the user) | What you ran, what you saw |
| 5 | left to the user | See below |
| 6–9 | carried over from round <N> | |
| 10 | not checked | Moved back partway through the check |

Needs manual action:

- Item 5
  1. In <directory>, run `<command>`
  2. What to do
  - Expected: what you should see; what counts as a failure

Also noticed: problems outside the items
```

- Leave out "Needs manual action" and "Also noticed" when there's nothing to put there.
- "Item" is the number, or, where there is none (checking against a version's goal, say), that part of the goal; for an item that references a document, the document's name plus the number inside it. When a whole section of the document passed, put it in one row; failed items and ones left to the user get a row each.
- If an item asks for another table, put it after this one, before "Needs manual action".
- "Who checked" is user, agent or sub-agent.
- This format is for rounds an agent writes. A round the user wrote keeps the user's own format; don't rewrite it into this one.

When the work is moved back or delayed partway through a check, write this round too, and write it before moving anything: the items already checked get their results, and the ones you didn't get to are "not checked". Otherwise whoever checks next can't tell where the last check stopped or which items failed.

Once written, a round changes in only one case: when the user has looked at the items left to them, change those items in the last round to what they found, noting that the user looked at them, without writing another round; earlier rounds stay as they are. In a linked worktree you can't edit a round that's already written, so write another one with `task check`: the new results for the items the user looked at, and "carried over from round <N>" for the ones that didn't change.

## 4. For what needs manual action, write how to do it

Write each item left to the user so that they can finish it just by following it, in both the check record and the reply. The user didn't check along with you: given only "take a look at the scrolling", they don't know where to look or what to look for.

- Prepare what you can first: build, make the data, open the page to look at, and leave the user only the step an agent can't do. Don't delete what you prepared yet; write where it is, and delete it when wrapping up.
- Where to start and what to do, step by step. Write commands in full so they can be copied, with the directory to run them in.
- What they should see, and what counts as a failure.
- How to tell you when they're done: say "passed", or say what they saw.
