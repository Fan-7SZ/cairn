# Changing fields with commands

The fields are the same set as the files in the table in SKILL.md section 3; none of them go into history.

| Field | Command |
|---|---|
| A card's `title`, `description` | `cairn card set <card> [-n <title>] [-d <description>]` |
| A task's `title`, `description` | `cairn task set <task> [-n <title>] [-d <description>]` |
| The project's `title`, `description` | `cairn project set [-n <title>] [-d <description>]` |
| A version's type, `goal`, build number, tag | `cairn version set <version> [-t <type>] [-g <goal>] [--build <build>] [--tag <tag>]` |
| A card's `materials`, `acceptance` | `cairn card material`, `cairn card acceptance` |
| A task's `materials`, `verification` | `cairn task material`, `cairn task verification` |
| A task's implementation notes `implementation.md` (whole) | `cairn task impl <task> <file>`; with `-` as `<file>`, it reads stdin |
| A task's check records in `checks/` (a new round) | `cairn task check <task> <file>`; with `-` as `<file>`, it reads stdin; it picks the file name, prints the path, and leaves earlier rounds as they are |
| A version's `materials`, `criteria` | `cairn version material`, `cairn version criteria` |
| The project's `materials` | `cairn project material` (no object argument) |
| A version's checkpoint list | `cairn version gate` |

`set` needs at least one option; `-d ""` and `-g ""` clear the field; `title` and the project's `description` are required and can't be passed empty. A version's type (`-t` with x, y or z) isn't in `version.json`; only `version set -t` changes it.

The list commands all have five subcommands; the number is the one `ls` prints, and the updated list is printed after each change. `add` and `modify` come with two sets of arguments: one for materials, one for acceptance criteria, verification steps and success criteria.

Materials, with a card's as the example:

```
cairn card material ls <card>
cairn card material add <card> <source> [-d <description>] [--tag <tag>]
cairn card material modify <card> <no> [<source>] [-d <description>] [--tag <tag>]    # give at least one, the rest stays; -d "" and --tag "" clear them
cairn card material rm <card> <no>
cairn card material mv <card> <no> --to <position>                      # --to is the position after the move
```

`<source>` is a single address; which section to read or what to look at goes into `-d`.

Acceptance criteria, verification steps and success criteria, with a card's acceptance criteria as the example, without `-d`:

```
cairn card acceptance ls <card>
cairn card acceptance add <card> "<content>" [--tag <tag>]
cairn card acceptance modify <card> <no> ["<content>"] [--tag <tag>]    # give the content, --tag or both; --tag "" clears the tag
cairn card acceptance rm <card> <no>
cairn card acceptance mv <card> <no> --to <position>                    # --to is the position after the move
```

`version gate` has the same five, always with the version ID and without `--tag`: `add <version> "<checkpoint>" [--at <position>]`, `modify <version> <no> "<checkpoint>"` (the name is required); `rm`, `mv` and `ls` are as above.

Once a card or task has ended, these commands keep only `material add`; see SKILL.md section 6.1 "After a card has ended"; locked cards and tasks refuse these commands (`ls` still works). To change `goal` or `criteria` of a verified version, first `cairn version unverify <version>`; see "Versions and releases" in SKILL.md section 5 "Work by phase"; a released version refuses the type, `goal`, `criteria` and checkpoints, while `--build`, `--tag` and `version material` work as usual.
