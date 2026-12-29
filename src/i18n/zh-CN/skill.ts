import type { Resource } from "../en/index.ts";

// skill sync 的文字, 中文译文

export default {
  help: {
    description: "管理项目里的 cairn skill 和说明文件",
    sync: "把 cairn skill 和说明文件里的 cairn 一节同步成这一版 cairn 的模板",
  },
  missingEnd: "缺少 {{marker}}: {{path}}",
  noPlatform: "还没选平台: 到 cairn config 里选",
  upToDate: "已经是最新的: {{root}}",
  synced_one: "同步了 {{count}} 项",
  synced_other: "同步了 {{count}} 项",
  question: "同步成 cairn 的模板?",
  action: {
    add: "新增",
    update: "更新",
    delete: "删除",
  },
} satisfies Resource["skill"];
