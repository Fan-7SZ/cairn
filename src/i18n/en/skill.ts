// skill sync 的文字, 英文原文

export default {
  help: {
    description: "manage cairn skills and guide sections in the project",
    sync: "sync cairn skills and guide sections with this cairn's templates",
  },
  missingEnd: "Missing {{marker}}: {{path}}",
  noPlatform: "No platform selected: choose one in cairn config",
  upToDate: "Already up to date: {{root}}",
  synced_one: "Synced {{count}} item",
  synced_other: "Synced {{count}} items",
  question: "Sync with cairn's templates?",
  action: {
    add: "add",
    update: "update",
    delete: "delete",
  },
} as const;
