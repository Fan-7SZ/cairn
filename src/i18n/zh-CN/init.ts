import type { Resource } from "../en/index.ts";

// init 的文字, 中文译文

export default {
  help: {
    description: "在当前文件夹里建好 cairn, 问项目名称、描述、agent 用哪个平台和项目语言（仅用户）",
  },
  needsTerminal: "init 要在交互终端里执行",
  insideWorktree: "在附属 worktree 里: 到 {{target}} 执行 init",
  alreadyExists: ".cairn/ 已存在: {{root}}",
  guideIsDirectory: "说明文件是个目录: {{path}}",
  failed: "init 失败",
  initialized: "已初始化 {{root}}",
  question: {
    title: "项目名称",
    description: "项目的一句话描述",
    platform: "agent 用哪个平台?",
    language: "项目语言",
  },
  otherPlatforms: "其他平台 (Cursor、opencode 等)",
  placed: {
    create: "新建",
    append: "追加",
    skip: "跳过",
  },
  next: {
    heading: "下一步:",
    or: "或 ",
    material: "加一份产品层文档",
    box: "加第一张卡片",
    edit: "在看板里编辑标题、描述和资料",
    sync: "把 skill 更新成最新的模板",
  },
} satisfies Resource["init"];
