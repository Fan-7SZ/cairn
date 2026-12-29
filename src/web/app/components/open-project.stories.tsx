import type { Meta, StoryObj } from "@storybook/react-vite";
import { action } from "storybook/actions";
import { type ListedProject, OpenProject } from "./open-project.tsx";

export default { title: "页面/打开项目", parameters: { layout: "fullscreen" } } satisfies Meta;

/** 造一个 days 天前打开的项目 */
function project(
  title: string,
  days: number,
  missing?: ListedProject["missing"],
  folder = `code/${title}`,
): ListedProject {
  const openedAt = new Date();
  openedAt.setDate(openedAt.getDate() - days);
  return {
    id: title,
    title,
    path: `/Users/me/${folder}`,
    shownPath: `~/${folder}`,
    openedAt: openedAt.toISOString(),
    missing,
  };
}

/** 摆列着这几个项目的页面 */
function pageStory(projects: ListedProject[], choosing = false): StoryObj {
  return {
    render: () => (
      <OpenProject
        projects={projects}
        choosing={choosing}
        onChooseFolder={action("onChooseFolder")}
        onOpen={action("onOpen")}
        onRemove={action("onRemove")}
      />
    ),
  };
}

export const Some: StoryObj = {
  name: "有几个",
  ...pageStory([
    project("项目名", 0),
    project("shop", 1),
    project("blog", 7),
    project(
      "把几个仓库里重复的脚手架收到一起",
      30,
      undefined,
      "work/internal/tools/scaffolding/shared-configuration-and-release-scripts",
    ),
  ]),
};

export const Missing: StoryObj = {
  name: "有不在的",
  ...pageStory([project("项目名", 0), project("blog", 1, "folder"), project("shop", 2, "project")]),
};

export const None: StoryObj = { name: "一个都没有", ...pageStory([]) };

export const Choosing: StoryObj = {
  name: "选文件夹的窗口正开着",
  ...pageStory([project("shop", 1)], true),
};
