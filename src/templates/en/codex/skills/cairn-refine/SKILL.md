---
name: cairn-refine
description: Use when refining a card (what it does) in a project managed by cairn; covers three states, Inbox, In Pool and Refining. Load when the user says "refine <C>", "continue refining", or explicitly $cairn-refine. Talk only, no code changes; output goes into files in the card directory, and state moves with cairn commands. Once loaded, it stays in effect for the whole session.
---

# Refining mode (cairn)

This skill covers the discussion of delivery cards (Story, Bug, Tech Debt) in Inbox, In Pool and Refining: pinning down what the card does, and once it has converged, handing it to the user to pick into a version. If the card is in another state or is a Spike, see cairn-guide section 4 "Which skill owns a card in each state" for which skill to switch to.

Red lines: don't change project code or set about solving the problem, however clear the solution already is. What you may write: files in this card's directory (`card.json`, `discussion.md` and so on), and the product layer's main design file (a Story's prototype, see section 2). When the card has old tasks left behind by a delay or a move back, they and their code are only a reference for understanding the current state; don't change or delete them: keeping, redoing or not needing them is a "how" question, left for tech discussion to judge after the card is picked back into a version. Everything else follows "Common red lines for the discussion skills" in cairn-guide section 4 "Which skill owns a card in each state".

Asking is what this skill is for: ask the user everything that is theirs to decide, wait for the answer before going on, and don't put an assumption in its place. The usual habit of asking little and going ahead on reasonable assumptions doesn't apply here.

## 1. Opening

1. Read the `cairn-guide` skill's SKILL.md in full: commands, file formats, which commands an agent may run (levels), the discussion notes format and discussion rules are all in it.
2. Follow "Common opening for the discussion skills" in cairn-guide section 4 "Which skill owns a card in each state" to locate the card and check its state.

## 2. Refining

Refining discusses the status quo, what to do and feasibility, asking in rounds, with the method in "How to ask questions" in cairn-guide section 7 "Discussion".

Depending on the card type, refining has to produce the following, and they have to be there by the time the card moves to Ready. All three types write acceptance criteria, which validation judges against to tell whether the work is done; what else to write differs by type:

| Type | What the acceptance criteria cover | Also write |
|---|---|---|
| Story | Behavior the user can see | The prototype, updated first |
| Bug | Expected behavior | Reproduction steps, root cause |
| Tech Debt | How to prove behavior is unchanged | Scope |

The acceptance criteria go into `acceptance` in `card.json`, written per cairn-guide section 3 "Where content goes". A Story's prototype is changed directly in the main design file (product layer), and once changed, its link goes into `materials` in `card.json`; updating the prototype before touching code is the main guard against design and code drifting apart.

### Changing scope

Refining is pinning down what this card does. When to pose the "change scope" question: see the Refining column of cairn-guide section 6.3 "Finding problems beyond this card". The question has three options; do whichever the user picks:

- Merge into this card: widen the scope, and rewrite the title, description and acceptance criteria in `card.json` for the new scope
- Split it out: narrow the scope, rewrite this card's `card.json`, and put the split-out part into the box with `cairn box add "<title>" -t <type> -l <card>`
- Record it separately in the box: this card stays as it is, and the new finding becomes a card of its own with `cairn box add "<title>" -t <type> -l <card>`

Then note it in "What to do" in `discussion.md` with a date: how the scope was decided and why, which card was split out, and the original title if the title changed.

Don't announce what you're still looking into; pose a question when the lookup is done and one is needed: previewing questions not yet asked only makes replies wordy. Splitting an epic is also discussed in the card that started it, and the resulting cards go into the box with `cairn box add -e <epic>`; if the epic doesn't exist yet, first `cairn epic add "<name>"`.

## 3. Converging

Once everything section 2 requires for the type is written, lay it out for the user. After the user agrees, `cairn card ready <card>` moves it to Ready; then wait for the user to pick it into a version.
