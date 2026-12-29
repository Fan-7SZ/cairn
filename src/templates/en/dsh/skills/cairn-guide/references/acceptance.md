# Acceptance criteria, verification steps, success criteria

A card's acceptance criteria (`acceptance`), a task's verification steps (`verification`) and a version's success criteria (`criteria`) are all lists, written the same way, answering different questions. cairn only stores them as given and shows them item by item; what's written is for the user and agents to judge.

## 1. Division of roles

| | A card's acceptance criteria | A task's verification steps | A version's success criteria |
|---|---|---|---|
| Answers | Did we build the right thing (validation) | Did we build the thing right (verification) | Did the version reach its goal |
| Written when | Refining | Tech discussion | When defining the version (define-version.md in the same directory); optional, and X, Y and Z versions can all have them; without them, checking goes against the goal |
| Judged by | `cairn-verify` goes through them item by item and lays out the evidence; what needs looking at in person is left to the user. Judging it done follows the level of `card done` | The side that didn't write this task's code, with `cairn-verify` | `cairn-version-check` goes through them item by item, before release |
| What to write | Story: behavior the user can see; Bug: expected behavior; Tech Debt: how to prove behavior is unchanged | Concretely how: commands, tests, manual test steps; they have to cover the acceptance criteria this task is responsible for | Results at the level of the goal, not steps |

Checkpoints (`gates.json`) are the release checklist every version goes through, not one of these three.

## 2. How to write each item

How much is enough: if whoever checks can do it just by following the item, without reading the code, it's enough. The person checking isn't the one who wrote the code, and doesn't know what the item leaves out.

- For checking code or files, write the command and the expectation: "run `grep -rn foo src/`, no results". Only "`foo` is gone" isn't enough.
- For checking documents, write which section to read, what to compare it with and what counts as matching. Only "the architecture page matches the code" isn't enough.
- When the function to call or the command to run can't be settled yet because the code isn't written, say what to test and what to expect: "call the function that parses dates directly with `2026-13-01`; it fails with `invalid date`". What the function is called and how to call it, the implementer writes in "How to run" in the implementation notes, and whoever checks reads the two together.
- Anything that has to be kept while the code is being written isn't an item; put it in the handoff, for the implementer to do: keeping a baseline before starting, breaking something to see whether a test fails. The item only says how to compare with what was kept: "run `<path of the script>`; the output before and after the change is identical".
- Items meant for the user to do get the `user` tag: `{"tag": "user", "text": "…"}`, or `--tag user`; in a document, start that item with `[user]`. They still have to say where to do it, what to do and what to expect. The tag records the original plan; when it comes to checking, the user can hand it to the agent, and the tag doesn't need changing back.

Say how (what operation to do, or what to check) and the expectation (what counts as passing). Items with an operation are written as scenarios: in what situation, doing what, what is expected to happen; items without one are written as what to check and what it should look like. Don't force a fixed sentence pattern: structural and constraint items don't fit one, and forcing them only produces awkward sentences.

Write only the operation and the expectation, not how the feature is implemented: the approach goes in the handoff, and whoever judges against the items doesn't need to know it.

## 3. In the item or in a document

- Only simple content goes directly into an item: something said in one sentence, without steps, groups or tables. Everything else goes into a document, with the item holding the document's absolute path. One list can mix both
- Related items for the same area of a feature go into the same document, even if one of them could be said in one sentence: one use of a document is gathering the items of one feature together
- New documents go in the object's own directory (the card's, task's or version's, as printed by `card show`, `task show` or `version show`), one per part, with a file name that says what's in it, and no naming scheme: documents are only reached through items, and names that describe the content are easier to follow than names after fields
- Existing documents (a section of the product layer, a prototype) are referenced directly, not copied; when pointing at a section, add "section name" after the path or link
- Every referenced document is registered in this object's `materials` (item 4 of cairn-guide section 0 "Four red lines"), including new ones, other objects' (such as a task referencing the card's acceptance document) and product-layer ones; when it is one section that is referenced, the source holds only the path or link, and the section name goes into that item's description. `materials` records every document this object uses. Transitional artifacts mentioned in items, like a copy of the code before the change or comparison scripts, aren't documents and aren't registered; see the same item 4

## 4. When reading

- Items that are paths or links: open them; every item inside counts as an item, judged one by one
- Where the handoff needs these documents, it references their addresses instead of copying their content; the handoff's "Verification" section only holds references, and how to run them (commands, environment) goes into the task's `verification`
- When what a task has to verify is the same as one of the card's acceptance documents, reference the card's document directly instead of writing another
