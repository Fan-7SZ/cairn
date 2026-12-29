import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ComponentProps } from "react";
import { t } from "#core/utils/i18n.ts";
import { StoryRouter } from "../ui/story.tsx";
import { CheckRecordSection } from "./check-record-section.tsx";

export default { title: "页面/核对记录" } satisfies Meta;

const records: ComponentProps<typeof CheckRecordSection>["records"] = [
  { round: 1, date: "2026-12-10" },
  { round: 2, date: "2026-12-11" },
].map(({ round, date }) => {
  const file = `${date}-round-${round}.md`;
  return { path: `/checks/${file}`, file, round, date };
});

const named = { path: "/checks/手测记录.md", file: "手测记录.md", name: "手测记录.md" };

/** 摆一节 */
function Records(props: Omit<ComponentProps<typeof CheckRecordSection>, "owner">) {
  return (
    <StoryRouter>
      <CheckRecordSection owner="/abcdef01/cards/C118" {...props} />
    </StoryRouter>
  );
}

export const CanAdd: StoryObj = {
  name: "核对记录，能添加",
  render: () => <Records records={[...records, named]} canAdd />,
};

export const Locked: StoryObj = {
  name: "核对记录，锁上",
  render: () => <Records records={records} lock={t("web.lock.done")} />,
};

export const None: StoryObj = {
  name: "核对记录，暂无",
  render: () => <Records records={[]} canAdd />,
};

export const Merged: StoryObj = {
  name: "核对记录，有合并进来的",
  render: () => (
    <Records
      records={[...records, { ...records[1], path: "/from-V5/checks/round-2.md", from: "V5" }]}
      canAdd
    />
  ),
};
