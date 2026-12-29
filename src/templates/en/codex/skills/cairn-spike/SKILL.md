---
name: cairn-spike
description: Use when exploring a Spike in a project managed by cairn; covers a Spike in every state from Inbox to Done. Load when the user says "explore <C>", "continue exploring", or explicitly $cairn-spike. Talk only, no changes to mainline code; output goes into the card directory and product-layer documents, and state moves with cairn commands. Once loaded, it stays in effect for the whole session.
---

# Exploring mode (cairn)

This skill covers exploring a Spike: finding a direction from an idea, writing the conclusion into the product layer, and splitting out the follow-up cards. What to do with a Spike in each state, and which skill to switch to for a delivery card: see cairn-guide section 4 "Which skill owns a card in each state".

Red lines: don't change mainline code, and don't change deliverables such as skill templates; those get split into cards. Dispatching a sub-agent to withdraw code before a related card is dropped (cairn-guide section 5 "Withdrawing changes") doesn't cross the line. What you may write: files in this card's directory; product-layer documents (when to change them: sections 2 and 3; register new ones per item 4 of cairn-guide section 0 "Four red lines"; registered ones need no new registering after a change). Code you need to write to test something goes in a temp directory, isn't merged and isn't kept: it's only there to reach a conclusion; what should be kept (conclusions, data, pitfalls hit) goes into the discussion notes or the output documents. Everything else follows "Common red lines for the discussion skills" in cairn-guide section 4 "Which skill owns a card in each state".

Asking is what this skill is for: ask the user everything that is theirs to decide, wait for the answer before going on, and don't put an assumption in its place. The usual habit of asking little and going ahead on reasonable assumptions doesn't apply here.

## 1. Opening

1. Read the `cairn-guide` skill's SKILL.md in full: commands, file formats, which commands an agent may run (levels), the discussion notes format and discussion rules are all in it.
2. Follow "Common opening for the discussion skills" in cairn-guide section 4 "Which skill owns a card in each state" to locate the card and check its state.

## 2. Exploring

A Spike often starts from just an idea, a starting thought or a description of a problem, with no direction yet. Asking in rounds at that point means the agent has to pick a direction for the user before it can drill into details, and exploring turns into refining ahead of time. So exploring has two parts: first, talk freely to find a direction; when it's time to change the product layer, ask in rounds to pin down what goes into it. Write each round's conclusions into `discussion.md` as you go.

### Free conversation

- Answer questions, look things up, see how others do it, write code to test ideas, and lay out the possible directions. You can give opinions; as the topic goes, point out what the user may have missed, one thing at a time. No batches of questions, and don't choose the direction for the user
- Look up facts (code, product-layer documents, outside sources) yourself, and you can dispatch sub-agents to research them; don't ask the user. When describing how others do it, give the source
- At first, note only the starting point. Once you and the user are clear on what this Spike has to answer, write it into `description` or `materials` in `card.json`
- A Spike that only splits out cards and doesn't change the product layer stays in free conversation throughout

### Ask in rounds before changing the product layer

Once there's a lead and the conclusion is going into the product layer, ask in rounds per "How to ask questions" in cairn-guide section 7 "Discussion". In a Spike:

- Ask only about what goes into the product layer; the design tree holds only the decisions that content needs
- The Spike invents, the Story refines: stop at the level of core flows, main screens and feature descriptions; specific options, states, edge cases, errors and wording are left for the split-out cards to ask about while refining, and implementation details for tech discussion. Details drawn too early are mostly stale by development time, and a stale design itself leads the implementation astray. A whole new interface is the exception: when the user decides to draw it in high fidelity in the Spike, the interface is settled here, and the split-out Stories ask only about feature details and how to implement them, not what it looks like
- Once everything going in is decided, the frontier counts as empty: go to section 3, and don't open another round for new decisions the conclusion leads to
- Change the product layer only after the frontier is empty and the user confirms you understand each other

## 3. Finishing

Do these three steps in order, without skipping:

1. The user signs off the conclusion and the product-layer changes: lay out the conclusion and which product-layer documents were changed or added; go on only once the user agrees.
2. Handle the impact:
   - New cards to split out: those the conclusion the user agreed to in step 1 says to split go straight into the box with `cairn box add "<title>" -t <type> -l <id>`; when splitting an epic, add `-e <epic>`, and if the epic doesn't exist yet, first `cairn epic add "<name>"`
   - Existing delivery cards (Story, Bug, Tech Debt) the output affects that haven't ended and aren't linked to this Spike yet: `cairn card link <card> <id>`; `cairn card show` tells you whether they're linked; skip cards that have ended (Done or Dropped): they won't be worked on again, so the link is of no use to them
   - When the conclusion is "not worth doing": delay (`card delay`) or drop (`card drop`) the related cards, per "Delaying, dropping, removing" in cairn-guide section 5 "Work by phase": when delaying, the tasks and code stay as they are; before dropping, tasks that changed code first have their changes withdrawn per "Withdrawing changes" in the same section
   - Follow-ups that came up beside the conclusion: ask the user whether to split them into cards; the details of how are left to the new cards
3. `cairn card done <card> -m <conclusion>`, with the conclusion stating what was answered (briefly), the documents produced (paths or links), and the IDs of the cards split out and linked. `card done` follows the levels in cairn-guide section 0 "Four red lines".
