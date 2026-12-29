import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { action } from "storybook/actions";
import { t } from "#core/utils/i18n.ts";
import type { NotSaved } from "../check.ts";
import { PageFrame } from "../ui/page.tsx";
import { StoryRouter } from "../ui/story.tsx";
import { CheckRecordAside } from "./check-record-aside.tsx";
import { CheckRecordForm } from "./check-record-form.tsx";

export default {
  title: "页面/写核对记录",
  parameters: { layout: "fullscreen" },
} satisfies Meta;

const URL = "/abcdef01/cards/C118";

const TEXT = `除了第 2 条，其他都通过。

1. 跑了 \`npx vitest run\`，全过
2. **没通过**：和表格里写的不一样
3. 逐条对过`;

const ITEMS = [
  "测试全过，现有测试文件一行不改（两种例外）",
  "/docs/输出比对.md",
  "对照 /docs/组件树.md 逐条核对",
];

const FILES = ["/docs/输出比对.md", "/docs/组件树.md"];

function Form({ start, notSaved }: { start: string; notSaved?: NotSaved }) {
  const [text, setText] = useState(start);
  return (
    <PageFrame>
      <CheckRecordForm
        label={t("web.page.newCheck")}
        owner={{ url: URL, name: "C118" }}
        name={t("web.list.round", { round: 2 })}
        date="2026-12-23"
        cancelTo={URL}
        text={text}
        notSaved={notSaved}
        onTextChange={setText}
        onSave={action("onSave")}
      />
      <CheckRecordAside kind="card" owner={URL} files={FILES} newTab toCheck={{ items: ITEMS }} />
    </PageFrame>
  );
}

/** 摆写核对记录的一页, 原因到画的时候才取, 切换语言时才跟着换 */
function formStory(name: string, start: string, notSaved?: () => NotSaved): StoryObj {
  return {
    name,
    render: () => (
      <StoryRouter>
        <Form start={start} notSaved={notSaved?.()} />
      </StoryRouter>
    ),
  };
}

export const Empty = formStory("空的", "");

export const Filled = formStory("有内容", TEXT);

export const Long = formStory("内容很长", `${TEXT}\n\n`.repeat(12));

export const Changed = formStory("这一轮被别处改了", TEXT, () => ({ kind: "changed" }));

export const NotLast = formStory("已不是最后一轮", TEXT, () => ({
  kind: "refused",
  reason: t("web.checkRecord.notLast", { round: 2 }),
}));

export const Ended = formStory("已完成", TEXT, () => ({
  kind: "refused",
  reason: t("web.lock.done"),
}));

export const Gone = formStory("文件没了", TEXT, () => ({
  kind: "refused",
  reason: t("web.error.notFound", { id: "2026-12-23-round-2.md" }),
}));
