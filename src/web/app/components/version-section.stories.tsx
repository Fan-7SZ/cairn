import type { Meta, StoryObj } from "@storybook/react-vite";
import { action } from "storybook/actions";
import { fireEvent, within } from "storybook/test";
import { t } from "#core/utils/i18n.ts";
import { StoryRouter } from "../ui/story.tsx";
import { type ListedVersion, VersionSection } from "./version-section.tsx";

export default { title: "页面/项目的版本" } satisfies Meta;

const patch: ListedVersion = {
  id: "V4",
  number: null,
  type: "z",
  goal: "修几个小问题",
  state: "open",
  assignment: null,
  total: 0,
  ended: 0,
};

const unreleased: ListedVersion[] = [
  { ...patch, id: "V5", type: "x", goal: "" },
  patch,
  {
    ...patch,
    id: "V3",
    type: "y",
    goal: "web UI",
    assignment: { assignee: "subagent", result: null },
    total: 12,
    ended: 12,
  },
  {
    ...patch,
    id: "V2",
    type: "y",
    goal: "进一步完善 cli 界面和交互逻辑，目标写得很长的时候在这一行里省略，不会折行，右边的状态和进度留在原来的位置，不会被挤出去，也不会盖在一起",
    state: "verified",
    assignment: { assignee: "user", result: "passed" },
    total: 93,
    ended: 93,
  },
];

const released: ListedVersion[] = [
  {
    ...patch,
    id: "V6",
    number: "0.2.0",
    goal: "",
    state: "released",
    total: 8,
    ended: 8,
  },
  {
    ...patch,
    id: "V1",
    number: "0.1.0",
    goal: "一个初步cairn版本，可以做到让cairn自己管理自己",
    state: "released",
    total: 20,
    ended: 20,
  },
];

function Versions({ versions }: { versions: ListedVersion[] }) {
  return (
    <StoryRouter>
      <VersionSection base="/abcdef01" versions={versions} onNew={action("onNew")} />
    </StoryRouter>
  );
}

export const States: StoryObj = {
  name: "版本，各种状态",
  render: () => <Versions versions={[...unreleased, ...released]} />,
};

export const Released: StoryObj = {
  name: "版本，展开已发布，没有进行中的",
  render: () => <Versions versions={released} />,
  play: async ({ canvasElement }) => {
    const row = await within(canvasElement).findByRole("button", {
      name: new RegExp(`^${t("web.badge.released")}`),
    });
    await fireEvent.click(row);
  },
};

export const Empty: StoryObj = {
  name: "版本，暂无",
  render: () => <Versions versions={[]} />,
};
