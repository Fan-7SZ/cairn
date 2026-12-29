import type { Resource } from "../en/index.ts";

// 设置 (config) 的文字, 中文译文

export default {
  help: {
    description: "设置 agent 权限、语言和平台（仅用户）",
    list: "列出每条命令的档位",
  },
  forAgents: "agent 不能执行, 提醒用户执行",
  needsTerminal: "config 要在交互终端里执行",
  saved: "已保存 {{file}}",
  platform: "平台",
  notSelected: "未选择",
  language: {
    project: "项目语言",
    output: "输出语言",
  },
  board: {
    title: "设置",
    changed_one: "已改 {{count}} 处",
    changed_other: "已改 {{count}} 处",
    tier: {
      allow: "allow  agent 直接执行",
      ask: "ask    你在聊天里要求或同意了, agent 才执行",
      deny: "deny   agent 不执行, 把命令交给你",
    },
    generalTab: "通用",
    generalNote: {
      platform: "平台      agent 所在的 harness 平台，决定安装哪一版 skill",
      project: "项目语言  skill 和 cairn 写进本项目的文件",
      output: "输出语言  cairn 打出的所有文字；全局，所有项目共用",
    },
    global: "（全局，所有项目）",
    apply_one: "应用 {{count}} 处改动?",
    apply_other: "应用 {{count}} 处改动?",
    hint: {
      switchGroup: "← → 切换分组",
      select: "↑ ↓ 选命令",
      switchLevel: "空格 切换档位",
      switchOption: "空格 切换选项",
      resetAll: "r 全部恢复默认",
      done: "Enter 结束",
      quit: "Esc 退出",
      choose: "← → 选择",
      confirm: "Enter 确定",
    },
  },
} satisfies Resource["config"];
