import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ToCheck } from "#core/services/check-records.ts";
import { PageFrame } from "../ui/page.tsx";
import { StoryRouter } from "../ui/story.tsx";
import { CheckRecordAside } from "./check-record-aside.tsx";

export default {
  title: "页面/核对记录的右侧",
  parameters: { layout: "fullscreen" },
} satisfies Meta;

// 写到的路径里只有这两份真有
const FILES = ["/docs/输出比对.md", "/docs/组件树.md"];

function asideStory(name: string, kind: "card" | "version", toCheck: ToCheck): StoryObj {
  return {
    name,
    render: () => (
      <StoryRouter>
        <PageFrame>
          <CheckRecordAside
            kind={kind}
            owner="/abcdef01/cards/C118"
            files={FILES}
            toCheck={toCheck}
          />
        </PageFrame>
      </StoryRouter>
    ),
  };
}

export const Items = asideStory("有条目", "card", {
  items: [
    "测试全过，现有测试文件一行不改（两种例外）",
    "/docs/输出比对.md",
    "对照 /docs/组件树.md 逐条核对",
    "打开 /posts/1 返回 404",
    "业务 view 里搜不到手写的分隔线、去空格、对齐",
    "代码架构页「设计系统」一节按本卡改写",
    { tag: "手测", text: "三个看板的 readKey 只写自己认的键" },
  ],
});

export const NoItems = asideStory("没有条目", "card", { items: [] });

export const Goal = asideStory("版本没写怎样算达成，显示目标", "version", {
  goal: "完善 cli 界面和交互逻辑，网页上能做命令行里的全部操作",
});

export const NoGoal = asideStory("目标也没写", "version", { goal: "" });
