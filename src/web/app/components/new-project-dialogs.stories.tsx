import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { action } from "storybook/actions";
import { fireEvent, screen } from "storybook/test";
import { platformName } from "#core/domain/platform.ts";
import type { PlacedPath } from "#core/services/init.ts";
import { t } from "#core/utils/i18n.ts";
import type { NewFolder } from "../open-folder.ts";
import { Button } from "../ui/button.tsx";
import { MainWorktreeDialog, NewProjectDialog } from "./new-project-dialogs.tsx";

export default { title: "弹框/新建项目" } satisfies Meta;

const NOTES: NewFolder = {
  path: "/Users/me/code/notes",
  shownPath: "~/code/notes",
  name: "notes",
};

const PLACED: PlacedPath[] = [
  { placed: "create", path: ".cairn/" },
  { placed: "skip", path: ".claude/skills/cairn-guide/" },
  ...["refine", "spike", "plan", "dispatch", "implement", "verify", "version-check"].map(
    (name) => ({ placed: "create" as const, path: `.claude/skills/cairn-${name}/` }),
  ),
  { placed: "append", path: "CLAUDE.md" },
];

/** 管弹框的开关, 和点开它的按钮 */
function useOpen(refused?: string) {
  const [open, setOpen] = useState(true);
  return {
    control: { open, onOpenChange: setOpen, changed: false, refused, done: false },
    trigger: (
      <Button variant="outline" onClick={() => setOpen(true)}>
        open
      </Button>
    ),
  };
}

/** 摆一个开着的新建项目的弹框, 点「新建」不会真的建 */
function NewProject({
  folder = NOTES,
  placed,
  refused,
}: {
  folder?: NewFolder;
  placed?: PlacedPath[];
  refused?: string;
}) {
  const { control, trigger } = useOpen(refused);
  return (
    <>
      {trigger}
      <NewProjectDialog
        control={control}
        folder={folder}
        created={placed && { kind: "created", id: "abcdef01", title: folder.name, placed }}
        onConfirm={action("onConfirm")}
        onEnter={action("onEnter")}
      />
    </>
  );
}

/** 填上描述, 再点名字是 label 的那个平台 */
function fill(label?: () => string) {
  return async () => {
    // 弹框画在画布外面
    const [, description] = await screen.findAllByRole("textbox");
    const target = { value: "记录和整理笔记" };
    await fireEvent.input(description as HTMLElement, { target, inputType: "insertText" });
    if (label) await fireEvent.click(screen.getByRole("radio", { name: label() }));
  };
}

export const Default: StoryObj = { name: "弹框/刚打开", render: () => <NewProject /> };

export const OtherPlatform: StoryObj = {
  name: "弹框/其他平台",
  render: () => <NewProject />,
  play: fill(() => platformName("agents")),
};

export const NoPlatform: StoryObj = {
  name: "弹框/不使用",
  render: () => <NewProject />,
  play: fill(() => platformName("none")),
};

export const Failed: StoryObj = {
  name: "弹框/没建成",
  render: () => (
    <NewProject refused={t("init.guideIsDirectory", { path: "/Users/me/code/notes/CLAUDE.md" })} />
  ),
  play: fill(),
};

export const LongPath: StoryObj = {
  name: "弹框/路径很长",
  render: () => (
    <NewProject
      folder={{
        path: "/Users/me/work/internal/tools/shared-configuration-and-release-scripts",
        shownPath: "~/work/internal/tools/shared-configuration-and-release-scripts",
        name: "shared-configuration-and-release-scripts",
      }}
    />
  ),
};

export const Created: StoryObj = {
  name: "弹框/建好的清单",
  render: () => <NewProject placed={PLACED} />,
};

export const CreatedWithoutPlatform: StoryObj = {
  name: "弹框/建好的清单，不使用",
  render: () => <NewProject placed={PLACED.slice(0, 1)} />,
};

/** 摆一个开着的请到主工作区新建的弹框 */
function MainWorktree() {
  const { control, trigger } = useOpen();
  return (
    <>
      {trigger}
      <MainWorktreeDialog
        control={control}
        worktree={{
          kind: "worktree",
          shownPath: "~/code/shop-fix",
          main: { path: "/Users/me/code/shop", shownPath: "~/code/shop", name: "shop" },
        }}
        onConfirm={action("onConfirm")}
      />
    </>
  );
}

export const Worktree: StoryObj = { name: "弹框/附属 worktree", render: () => <MainWorktree /> };
