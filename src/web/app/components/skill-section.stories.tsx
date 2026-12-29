import type { Meta, StoryObj } from "@storybook/react-vite";
import { type ComponentProps, useState } from "react";
import { action } from "storybook/actions";
import type { Platform, PlatformChoice } from "#core/domain/platform.ts";
import type { Action, PlatformDiff, SyncPlan } from "#core/services/skills.ts";
import { SkillSection, UpdateSkillsDialog } from "./skill-section.tsx";

export default { title: "页面/设置的 skill" } satisfies Meta;

const few: PlatformDiff = {
  platform: "claude",
  skills: [
    {
      name: "cairn-guide",
      files: [
        { path: "SKILL.md", action: "update" },
        { path: "references/revert.md", action: "update" },
      ],
    },
    { name: "cairn-spike", files: [{ path: "SKILL.md", action: "add" }] },
  ],
  guide: "update",
};

/** 摆很多个文件, 弹框里放不下, 长的文件名折行 */
const manyOf = (platform: Platform, action: Action): PlatformDiff => ({
  platform,
  skills: ["cairn-guide", "cairn-plan", "cairn-refine", "cairn-spike"].map((name) => ({
    name,
    files: ["SKILL.md", "references/revert.md", "references/small-deviation.md"].map((path) => ({
      path,
      action,
    })),
  })),
  guide: action,
});

const planOf = (platform: PlatformChoice, ...diffs: PlatformDiff[]): SyncPlan => ({
  root: "/work/demo",
  language: "en",
  platform,
  platforms: diffs,
});

/** 摆开着的弹框 */
function OpenDialog({
  changed = false,
  ...props
}: Pick<ComponentProps<typeof UpdateSkillsDialog>, "plan" | "changedSetting"> & {
  changed?: boolean;
}) {
  const [open, setOpen] = useState(true);
  return (
    <UpdateSkillsDialog
      control={{ open, onOpenChange: setOpen, changed, refused: undefined, done: false }}
      onConfirm={action("onConfirm")}
      {...props}
    />
  );
}

/** 摆平台和更新两行, 平台能点 */
function Section({ saved }: { saved: PlatformChoice | null }) {
  const [platform, setPlatform] = useState(saved);
  return (
    <SkillSection
      platform={platform}
      onPlatformChange={setPlatform}
      onUpdate={action("onUpdate")}
    />
  );
}

export const Chosen: StoryObj = {
  name: "选过平台",
  render: () => <Section saved="claude" />,
};

export const NotChosen: StoryObj = {
  name: "没选过平台",
  render: () => <Section saved={null} />,
};

export const Update: StoryObj = {
  name: "弹框/更新 skill",
  render: () => <OpenDialog plan={planOf("claude", few)} />,
};

export const UpdateAndDelete: StoryObj = {
  name: "弹框/更新 skill，有要删除的",
  render: () => <OpenDialog plan={planOf("claude", few, manyOf("agents", "delete"))} />,
};

export const Changed: StoryObj = {
  name: "弹框/更新 skill，清单换过",
  render: () => <OpenDialog plan={planOf("claude", few)} changed />,
};

export const ManyChanged: StoryObj = {
  name: "弹框/更新 skill，文件很多、清单换过",
  render: () => <OpenDialog plan={planOf("claude", manyOf("claude", "update"))} changed />,
};

export const LanguageChanged: StoryObj = {
  name: "弹框/改了项目语言",
  render: () => <OpenDialog plan={planOf("claude", few)} changedSetting="language" />,
};

export const PlatformChanged: StoryObj = {
  name: "弹框/换了平台",
  render: () => (
    <OpenDialog
      plan={planOf("agents", manyOf("agents", "add"), manyOf("claude", "delete"))}
      changedSetting="platform"
    />
  ),
};

export const OnlyDelete: StoryObj = {
  name: "弹框/换成不使用，只有删除",
  render: () => (
    <OpenDialog plan={planOf("none", manyOf("claude", "delete"))} changedSetting="platform" />
  ),
};
