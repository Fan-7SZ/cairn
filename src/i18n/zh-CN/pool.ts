import type { Resource } from "../en/index.ts";

// 待办池的文字, 中文译文

export default {
  help: {
    description: "待办池: 列出、添加、从这里查看一张卡片",
    list: "列出待办池里的卡片",
    filterType: "按卡片类型筛选",
    filterEpic: "按分组筛选",
    filterState: "按状态筛选",
    filterVersion: "按版本筛选",
    all: "包括完成和废弃的卡片",
    add: "把卡片直接加进待办池, 缺的会问（仅用户）",
    title: "要加的卡片标题, 不给就问",
    type: "卡片类型, 不给就问",
    epic: "分组名称或编号, 新名称在终端里确认后新建",
    epicDescription: "分组的一句话描述, 要和 -e 一起给",
    oneLineDescription: "一句话描述",
    link: "关联的卡片或 Task, 可以给多次",
    blockedBy: "被哪张卡片或 Task 挡住, 可以给多次",
    show: "从待办池的角度查看一张卡片, 还在收件箱的给出警告",
    cardId: "卡片编号",
    pick: "把卡片挑进版本: ready → discussing (Spike: pool → exploring)",
  },
  addNeedsTerminal: "没有终端时 pool add 要给标题和 -t <type>",
  epicDescriptionNeedsEpic: "选项不对: --epic-desc 要和 -e <epic> 一起给",
  titleQuestion: "标题?",
  added: "卡片 {{id}} 已进待办池",
  stillInBox: "卡片 {{id}} 还在收件箱, 用 box show",
  versionNotFound: "版本不存在: {{version}}",
  empty: "没有卡片",
  column: {
    id: "编号",
    type: "类型",
    title: "标题",
    state: "状态",
    version: "版本",
    blockedBy: "依赖",
    links: "关联",
  },
} satisfies Resource["pool"];
