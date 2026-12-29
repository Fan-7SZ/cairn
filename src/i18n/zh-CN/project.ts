import type { Resource } from "../en/index.ts";

// 项目描述的文字, 中文译文

export default {
  help: {
    description: "项目描述",
    show: "查看项目的详情",
    set: "修改项目的标题或描述",
    newTitle: "新标题",
    newDescription: "新的一句话描述",
    materials: "按序号列出、添加、修改、删除、移动产品层文档",
    edit: "在看板里编辑 project.json 的标题、描述和资料（仅用户）",
  },
  setNeedsChange: "project set 要给 -n <title> 和/或 -d <description>",
  emptyTitle: "标题是空的: -n <title>",
  emptyDescription: "描述是空的: -d <description>",
  editNeedsTerminal: "project edit 要在交互终端里执行",
  subject: "项目",
  show: {
    productDocs: "产品层文档",
    noMaterials: "还没有文档, 用 cairn project material add <source> 添加",
  },
  editGuide: {
    title: "项目名称",
    description: "项目的一句话描述",
    materials: "和当前项目相关联的产品层文档的路径与链接",
  },
} satisfies Resource["project"];
