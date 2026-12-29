// init 的文字, 英文原文

export default {
  help: {
    description:
      "set up cairn in the current folder and ask for the project name, description, the platform your agent runs on and the project language (for user only)",
  },
  needsTerminal: "init requires an interactive terminal",
  insideWorktree: "Inside a worktree: run init in {{target}}",
  alreadyExists: ".cairn/ already exists: {{root}}",
  guideIsDirectory: "Guide file is a directory: {{path}}",
  failed: "Init failed",
  initialized: "Initialized {{root}}",
  question: {
    title: "Project name",
    description: "Description of the project",
    platform: "Which platform does your agent run on?",
    language: "Project language",
  },
  otherPlatforms: "Other platforms (Cursor, opencode, etc.)",
  placed: {
    create: "create",
    append: "append",
    skip: "skip",
  },
  next: {
    heading: "Next:",
    or: "or ",
    material: "add a product material",
    box: "add the first card",
    edit: "edit title, description and materials on a board",
    sync: "update skills to the latest templates",
  },
} as const;
