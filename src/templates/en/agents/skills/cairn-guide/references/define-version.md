# Defining a version

Settle with the user what a version is meant to deliver: its type, goal and success criteria, and what's in and what's out. A version can first be created as an empty shell with only a type, and these filled in here later.

Red lines: don't change project code, add cards or pick cards for the user. You may write only the goal, success criteria and materials in `version.json`, and the document on what's in and what's out in the version's directory.

## 1. Before the version exists

- First run `cairn version ls`. If there's already an unreleased version, ask the user whether to create a new one or define the existing one, and carry on once they've answered: a version can first be created as an empty shell, so the new version the user means may already exist. To define the existing one, follow section 2.
- Settle the type and the goal with the user. The type says which part of the version number goes up when this version is released, and the user decides it: X major, the core shape of the product changes; Y minor, new features, or changes to existing ones; Z patch, fixes, or improvements users can't see; a Z version takes no stories.
- Write out `cairn version new -t <type> -g "<goal>"` for the user to run, with x, y or z as `<type>`; if the goal isn't settled yet, leave out `-g` and press Enter when asked for the goal. The command needs an interactive terminal, so an agent can't run it; write it out for the user whatever its level.
- Once the user has run it, carry on with section 2, using the ID it prints.

## 2. Once the version exists

The same goes for an empty shell without a goal:

- Goal: one sentence, `cairn version set <version> -g "<goal>"`. If the goal of a version that already has success criteria is widened, adding a new part, add a success criterion for the new part. The reason: a version with success criteria is checked only item by item (cairn-version-check section 2); without one, the new part would go unchecked.
- Success criteria: optional, and X, Y and Z versions can all have them; `cairn version criteria add <version> "<content>"`, written following acceptance.md in the same directory. Without them, checking goes against the goal.
- What's in and what's out: write it as a document in the version's directory (the directory of the path on the last line of `version show`), with a file name that says what it holds, then register it with `cairn version material add <version> <path>`, with the document's absolute path as `<path>`.
- To change the goal or success criteria of a verified version, first `cairn version unverify <version>`; see "Versions and releases" in cairn-guide section 5. With the verification withdrawn, the version has to be checked and verified again; when the user wants it checked, use `cairn-version-check`.
- Once written, lay it out for the user to look over.

Don't pick cards for the user or create cards: which cards go into the version is the user's trade-off, and the user picks them with `cairn card pick <card> -i <version>`. If part of the goal has no card doing it yet, list that for the user.
