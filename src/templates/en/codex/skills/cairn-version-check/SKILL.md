---
name: cairn-version-check
description: Use in a project managed by cairn, once all of a version's cards have ended, to check it, mark it verified, tick its checkpoints and release it. Load when the user says "check <version>", "is <version> ready to ship", "release <version>", or explicitly $cairn-version-check. Checking goes item by item against the goal and the success criteria, writes the check record, then goes through the checkpoints; commands follow their levels.
---

# Checking and releasing versions (cairn)

This skill covers checking and releasing a version: once all its cards have ended and the user wants it checked, check the goal, mark it verified, go through the checkpoints and release it. Checking tasks and cards uses `cairn-verify`; defining and merging versions are in `cairn-guide`, see section 1.

Red lines: don't change project code, add cards or pick cards for the user. What you may write: check records in `checks/` in the version's directory; `version.json` (items that lack content or have small wording flaws); the ticks in `gates.json` (following the level of `version check`, section 3).

## 1. Opening

1. Read the `cairn-guide` skill's SKILL.md in full.
2. Work out what the user wants; if you can't tell, ask the user:
   - Defining a version, or merging one version into another: not covered by this skill. Follow the document that "Versions and releases" in cairn-guide section 5 points to; which files you may write follows that document too.
   - Checking and releasing ("check <version>", "is <version> ready to ship", "release <version>", or only a version given, without saying what to do): `cairn version review <version>` lists the goal, success criteria, referenced documents and cards; then:
     - Some cards haven't ended: list them and stop. Whether to finish them or delay them out of the version is the user's call.
     - Already released: explain the state and stop. For what can still be added after release, see "Versions and releases" in cairn-guide section 5.
     - Already verified: mark who is checking first, then skip section 2 and carry on from section 3.
     - Otherwise, mark who is checking first, then start at section 2.

Mark it with `cairn version reviewer <version> <who>` before you start, so the user can see it in `version ls`: if you're a sub-agent dispatched by another session, `<who>` is `subagent`, otherwise `agent`. Once marked, the version takes no cards, so they don't change halfway through the check. To add cards to it or merge another version into it, first `cairn version reviewer <version> user`, then ask the user to pick.

## 2. Check the goal

Follow references/checking.md in cairn-guide, and write the check record in `checks/` in the version's directory, at the path `cairn version review <version>` prints. What versions merged in left behind is in `from-<ID>/checks/`, and doesn't count toward this version's rounds.

- If there are success criteria, check them one by one. Where one lacks content, this session fills it in directly, following cairn-plan section 5, and looks for the expectation in the discussion notes of this version's cards and the product-layer documents; if what it checks has to change, ask the user first. An item a merge wrote from a goal (step 2 of references/merge-version.md in cairn-guide; tagged with a version's ID: the merged-in version's goal, or this version's own goal when it had no success criteria) may be only a goal sentence that doesn't say how to check it. If so, check it against the goal as the next point does, listing which card did which part of it and which part no card did, and leave whether it's reached for the user to say, rather than filling it in as an item that lacks content. If it does say how to check it (for example, because it was combined with an existing item), check it as usual.
- If there are no success criteria, check against the goal: list which card did which part of the goal, and which part no card did. The goal doesn't say how to check it or what to expect, so whether it's reached is for the user to say: write "left to the user", and change it to passed or failed once they've said.
- All passed: first fix the items whose wording has small flaws (they can't change once the version is verified), then `cairn version verify <version>`, following its level. If you ran it, leave the mark as it is and carry on with the checkpoints (section 3); if the user has to run it or you have to ask them first, mark `cairn version reviewer <version> user --passed`, then write the command out for the user.
- Some failed: first mark `cairn version reviewer <version> user --failed`, even if other items are left to the user as well; then lay out where they fall short. Whether to add cards, delay or change the goal is the user's call.
- None failed, but some are left for the user to say (including when you check against the goal and whether it's reached is for the user to say): mark `cairn version reviewer <version> user`, and write out clearly what the user has to look at or say.
- Once the user has answered and you carry on checking, first mark yourself again as section 1 says.

## 3. Checkpoints

`cairn version gate ls <version>` lists them; with no checkpoints, skip this section.

- For each one, say whether it has been done, and give the evidence. For things someone has to go and do (submitting for review, updating screenshots) that haven't been done, list them for the user; don't do them for the user.
- Ticking follows the level of `version check`. That command needs an interactive terminal, so an agent can't run it; what you can do is change `check` in `gates.json`. So at deny, don't edit the file; list the results for the user, who runs `cairn version check <version>`. At ask, ask the user, and edit it only once they agree. Editing the file directly goes by the level too, because otherwise what the user set in `cairn config` would have no effect.
- When you stop to wait for the user, change the mark: if there are checkpoints the user has to go and do (submitting for review, updating screenshots), `cairn version reviewer <version> user`; if everything has been done and only the user's ticking is left, `cairn version reviewer <version> user --passed`.

## 4. Release

Once the version is verified and every checkpoint is ticked: `cairn version release <version> -m "<notes>" [--build <build>] [--tag <tag>]`. It needs an interactive terminal, so write the command out for the user and change the mark to `cairn version reviewer <version> user --passed`; if section 3 still has checkpoints the user has to go and do, keep the `user` mark from there. Either way, don't leave `Agent Checking` on when you stop: the user would think the check is still going, and the version would keep refusing cards.

- `<notes>` is the release notes: required, saying what this version changes for users, and fixed once released. Draft it from the goal and the cards that are done, and put the draft in the command you write out; whether to use it or change it is the user's call.
- The changelog `release.md` (the cards and tasks that are done) is generated on release, so don't write one yourself.
- Before release a version goes by its ID, and the version number is given only now: cairn raises one part of the latest released version number according to the version's type, whoever releases first gets their number first, and the release summary shows it.
- The first time a project releases with cairn, the command asks for the starting version number first, filled in with the one cairn worked out. If the project has released versions before, ask the user to change it to follow on from the old number; later versions go up from there.
