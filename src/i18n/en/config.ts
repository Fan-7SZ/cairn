// 设置 (config) 的文字, 英文原文

export default {
  help: {
    description: "set agent permissions, languages and platform (for user only)",
    list: "print the level of every command",
  },
  forAgents: "for agents: remind user to run it",
  needsTerminal: "config requires an interactive terminal",
  saved: "Saved {{file}}",
  platform: "platform",
  notSelected: "not selected",
  language: {
    project: "project language",
    output: "output language",
  },
  board: {
    title: "Settings",
    changed_one: "{{count}} changed",
    changed_other: "{{count}} changed",
    tier: {
      allow: "allow  agents run it",
      ask: "ask    agents run it only when you asked for it or agreed in chat",
      deny: "deny   agents don't run it; they hand the command to you",
    },
    generalTab: "general",
    generalNote: {
      platform: "platform          your agent's harness; decides which skills to install",
      project: "project language  skills and files cairn writes into this project",
      output: "output language   everything cairn prints; global, shared by all projects",
    },
    global: "(global, all projects)",
    apply_one: "Apply {{count}} change?",
    apply_other: "Apply {{count}} changes?",
    hint: {
      switchGroup: "← → switch group",
      select: "↑ ↓ select",
      switchLevel: "Space switch level",
      switchOption: "Space switch option",
      resetAll: "r reset all",
      done: "Enter done",
      quit: "Esc quit",
      choose: "← → choose",
      confirm: "Enter confirm",
    },
  },
} as const;
