<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/Fan-7SZ/cairn/main/assets/logo-dark.svg">
    <img src="https://raw.githubusercontent.com/Fan-7SZ/cairn/main/assets/logo-light.svg" alt="cairn" height="72">
  </picture>
</p>

<p align="center">Project management for solo developers working with AI agents</p>

<p align="center">
  <a href="https://github.com/Fan-7SZ/cairn/actions/workflows/ci.yml"><img src="https://github.com/Fan-7SZ/cairn/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://www.npmjs.com/package/@fan-7sz/cairn"><img src="https://img.shields.io/npm/v/@fan-7sz/cairn" alt="npm version"></a>
  <a href="https://github.com/Fan-7SZ/cairn/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
</p>

<p align="center">English | <a href="https://github.com/Fan-7SZ/cairn/blob/main/README.zh-CN.md">简体中文</a></p>

cairn keeps plans, progress and documents in one place, and takes every idea through the same process until it is released. Use it in the browser or from the terminal. When you work with an agent such as Claude Code or Codex, the skills that come with cairn have it follow the same process.

cairn is not a harness. Your agent still runs in the tool you already use, while cairn takes care of the process and the records. It works just as well without an agent.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/Fan-7SZ/cairn/main/assets/en/overview-dark.png">
  <img src="https://raw.githubusercontent.com/Fan-7SZ/cairn/main/assets/en/overview-light.png" alt="The Overview page, with the cards that need attention and the ones in progress">
</picture>

## Why cairn

As a project grows, attention is the first thing to run short. More and more work is under way at once, and how far each piece has got, what is left and what is waiting for a decision all have to be kept in mind. Most of the documents are written for the AI, and none of them shows a person the whole picture.

Design and implementation also tend to go round in circles. Coding starts before the design is clear, something turns out to be wrong halfway through, the design changes, and the code has to be redone. After a few rounds, the result has drifted from the original idea, and it is hard to say when it will be done.

To cut down on this, the workflow in cairn takes inspiration from two places. It borrows terms from project management, such as stories, spikes and acceptance criteria, to describe what to build and what counts as done. It also follows [grill-me](https://github.com/mattpocock/skills/tree/main/skills/productivity/grill-me) by Matt Pocock, where the agent asks questions round by round to settle the details before any code is written. The workflow starts with what to build, moves on to how to build it, then to implementation and verification, and ends with a person validating the result.

Once the process has several steps, each one depends on the conclusions before it: implementation needs the outcome of the discussion, and verification needs the acceptance criteria. If these only exist in a conversation, they are of no use in the next session, so every step needs to leave a document behind.

But keeping progress and documents up to date by hand leads back to the first problem: not enough attention. So cairn brings markers, process and document management together. Every piece of work is marked with the step it has reached, and its documents are kept with it, so none of this has to be kept in mind.

The work within each step can be handed to an agent, and cairn comes with a set of skills that tell it what to do at each stage and which documents to leave behind. But skills are only instructions, and a step can still be missed. So cairn also provides a command line tool, shared by agents and people, and every step of the workflow goes through it. When the conditions are not met, the command refuses: a card with open tasks, for example, cannot go into validation. This way the workflow is followed whether the code is written by an agent or by hand, and attention can go to what needs a person's judgement: what to build, what it should be like and when to release.

## Install

cairn needs [Node.js](https://nodejs.org) 22.22 or later. Pick one of the three ways below.

From npm:

```bash
npm install -g @fan-7sz/cairn
```

From a release: download the package from [Releases](https://github.com/Fan-7SZ/cairn/releases), then run this in the folder you saved it to (1.0.0 as an example):

```bash
npm install -g ./fan-7sz-cairn-1.0.0.tgz
```

From source:

```bash
git clone https://github.com/Fan-7SZ/cairn.git
cd cairn
npm ci
npm run build
npm link
```

The `cairn` command points to this folder, so keep it after installing.

## Create your first project

Run this in your project folder. It can be empty or an existing repository.

```bash
cairn init
```

cairn asks for a name, a description, the platform your agent runs on and the project language. It then creates a `.cairn/` folder for your data, which git ignores, and adds the skills for your agent.

Open the project in the browser:

```bash
cairn web
```

Create a card there, or add one from the terminal:

```bash
cairn box add "Add dark mode" -t story
```

## From idea to release

Every piece of work is a **card**. It is refined, picked into a **version**, split into **tasks**, implemented and verified, validated, and released with its version. The discussions, acceptance criteria and check records are all kept with the card.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/Fan-7SZ/cairn/main/assets/en/flow-dark.svg">
  <img src="https://raw.githubusercontent.com/Fan-7SZ/cairn/main/assets/en/flow-light.svg" alt="The process from recording a card to releasing it">
</picture>

The user guide explains each step, with a complete example. Open it from "User guide" at the bottom of the sidebar in `cairn web`.

## Work with your agent

Start your agent in the project folder and say "refine C1", or call a skill directly, such as `/cairn-refine C1` in Claude Code. The agent looks at the current state of the project first, then asks questions round by round, each with a recommended answer. This is from a real conversation about adding dark mode to a blog, shortened:

> **You**
>
> `/cairn-refine C1`
>
> **Agent**
>
> `Skill cairn-guide` · `Bash cairn card show C1` · `Read css/style.css`
>
> Q2 - Toggle control: "Let readers switch by hand" needs a UI control. Should it be a two-state toggle (light/dark) … or a three-state control (auto/light/dark) so a reader can go back to "follow system" after overriding it?
>
> ➡️ Two-state toggle: it covers the stated need … with a simpler control
>
> **You**
>
> Q2: make it three states, Auto, Light and Dark. I want readers to be able to go back to following the system. Everything else as you recommend.

What you settle on is written up as acceptance criteria and kept with the card. The skills for each stage:

| Skill | Used for |
|---|---|
| `cairn-refine` | Settling what a card should do, and its acceptance criteria |
| `cairn-spike` | Exploring a question before deciding what to build |
| `cairn-plan` | Working out how to implement a card, and splitting it into tasks |
| `cairn-dispatch` | Developing several cards at once |
| `cairn-implement` | Implementing a task |
| `cairn-verify` | Verifying a task or validating a card |
| `cairn-version-check` | Checking a version before release |

cairn has skills written for Claude Code, Codex, dsh and Antigravity, and a general set for others such as Cursor and opencode.

By default, creating versions, picking cards into versions, finishing cards and releasing are left to you. Run `cairn config` to change what your agent is allowed to do.

## Use the terminal

Most of what you do in the browser also works from the terminal.

| Command | What it does |
|---|---|
| `cairn box ls` | List new cards in the inbox |
| `cairn box triage` | Go through the inbox one by one and accept cards into the pool |
| `cairn pool ls` | List accepted cards and their states |
| `cairn card show C1` | Show a card with its tasks, documents and history |
| `cairn version new` | Create a version |
| `cairn card pick C1 -i V1` | Pick a card into a version |
| `cairn task ls` | List tasks by state |
| `cairn card done C1 -m "conclusion"` | Finish a card after validation |
| `cairn version release V1 -m "release notes"` | Release a version |
| `cairn skill sync` | Update the skills in a project after upgrading cairn |

Run `cairn --help`, or add `--help` to any command, to see the rest.

## What's next

- Keep the skills up to date as agent platforms change
- A VS Code extension, to use cairn inside the editor
- An MCP server, so agents can call cairn directly (under consideration)

## Contributing

```bash
git clone https://github.com/Fan-7SZ/cairn.git
cd cairn
npm ci
npm run dev -- --help   # run cairn from source
npm run check           # type check
npm run lint
npx vitest run          # unit tests
npm run test:e2e        # browser tests, needs Google Chrome
```

## License

[MIT](https://github.com/Fan-7SZ/cairn/blob/main/LICENSE)
