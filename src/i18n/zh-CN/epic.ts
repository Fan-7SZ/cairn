import type { Resource } from "../en/index.ts";

// 分组的文字, 中文译文

export default {
  help: {
    description: "管理分组",
    add: "新建一个分组",
    name: "分组名称",
    oneLineDescription: "一句话描述",
    set: "修改分组的名称或描述",
    epic: "分组名称或编号",
    newName: "新名称",
    newDescription: "新的一句话描述",
    list: "列出全部分组",
    attach: "把卡片加进分组 (从原来的分组移出)",
    cardIds: "一个或多个卡片编号",
    detach: "把卡片移出分组",
    remove: "删除一个没有卡片的分组",
  },
  created: "分组 {{id}} {{name}} 已新建",
  setNeedsChange: "epic set 要给 -n <name> 和/或 -d <description>",
  updated: "分组 {{id}} 已更新: {{changes}}",
  attached: "卡片 {{card}} 已加进 {{epic}}",
  attachedFrom: "卡片 {{card}} 已加进 {{epic}} (从 {{from}} 移出)",
  detached: "卡片 {{card}} 已移出 {{epic}}",
  removed: "分组 {{id}} {{name}} 已删除",
  notFound: "分组不存在: {{id}}",
  nameLooksLikeId: "分组名称 {{name}} 像编号, 换一个名称",
  alreadyExists: "分组 {{name}} 已存在",
  alreadyIn: "卡片 {{card}} 已经在分组 {{epic}} 里",
  notIn: "卡片 {{card}} 不在分组 {{epic}} 里",
  stillHasCards: "分组 {{id}} 还有 {{total}} 张卡片: {{cards}}, 先移出去",
  newEpicQuestion: "新建分组 {{name}}?",
  empty: "还没有分组, 用 epic add 新建, 或者加卡片时用 -e",
  column: {
    id: "编号",
    name: "名称",
    description: "描述",
    cards: "卡片数",
  },
} satisfies Resource["epic"];
