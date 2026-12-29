import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { action } from "storybook/actions";
import type { FocusVersion } from "#core/services/focus.ts";
import type { CardTree, ProjectTree, TreeMaterial } from "#core/services/tree.ts";
import { t } from "#core/utils/i18n.ts";
import type { LoadedTree } from "../page-error.ts";
import { Page, PageFrameWithSidebar } from "../ui/page.tsx";
import { PageHeader, PageHeaderTitle } from "../ui/page-header.tsx";
import { SidebarProvider } from "../ui/sidebar.tsx";
import { Hovered, StoryRouter } from "../ui/story.tsx";
import { AppSidebar, type SidebarData } from "./app-sidebar.tsx";
import type { ProjectSwitch } from "./project-menu.tsx";

export default { title: "页面/侧栏", parameters: { layout: "fullscreen" } } satisfies Meta;

const PROJECT = { id: "abcdef01", title: "shop" };

const VERSIONS: Omit<FocusVersion, "focused">[] = [
  { id: "V4", type: "x", goal: "能给别人用" },
  { id: "V3", type: "z" },
  { id: "V2", type: "y", goal: "进一步完善 cli 界面和交互逻辑，补齐网页上还缺的几页" },
];

/** 造侧栏上的数据, focused 是聚焦的版本 */
function sidebarData(focused: string[], hasNewCards = false): SidebarData {
  return {
    hasNewCards,
    counts: { attention: 7, inbox: 10, pool: 12, tasks: 9 },
    versions: VERSIONS.map((version) => ({ ...version, focused: focused.includes(version.id) })),
  };
}

/** 造能切换到的项目 */
function switcher(titles: string[]): ProjectSwitch {
  return {
    projects: titles.map((title, index) => ({
      id: String(index).padStart(8, "0"),
      title,
      path: `/Users/me/code/${title}`,
      openedAt: "2026-12-24T01:00:00.000Z",
    })),
    choosing: false,
    onOpen: action("onOpen"),
    onChooseFolder: action("onChooseFolder"),
    onNewProject: action("onNewProject"),
  };
}

const ALL = ["V4", "V3", "V2"];

const NO_VERSIONS: SidebarData = {
  hasNewCards: false,
  counts: { attention: 1, inbox: 10, pool: 4, tasks: 0 },
  versions: [],
};

function file(name: string, missing = false): TreeMaterial {
  return { kind: "file", name, path: `/docs/${name}`, missing };
}

const card: CardTree = {
  kind: "card",
  id: "C118",
  type: "debt",
  title: "设计系统补齐语义组件，业务视图不再用 Box 自己拼",
  materials: [
    file("重复清单.md"),
    file("讨论.md"),
    file("组件树.md", true),
    file("组件截图.png"),
    { kind: "link", name: "设计系统（C68）", url: "https://example.com/" },
    { kind: "link", name: "example.com", url: "https://example.com/" },
    file("compare.sh"),
  ],
  tasks: [
    { id: "T245", title: "Table 改组合写法" },
    { id: "T246", title: "Section、List 一族和外观单元" },
    { id: "T247", title: "Board、SelectBar、Hints 一族" },
  ],
};

const project: ProjectTree = {
  kind: "project",
  unreleased: [{ id: "V2", label: "V2" }],
  released: [{ id: "V1", label: "0.1.0" }],
  epics: [
    { id: "E1", name: "卡片" },
    { id: "E2", name: "版本" },
  ],
  materials: ["spec.md", "workflow.md", "storage.md", "web_ui.md"].map((name) => file(name)),
};

/** 摆一个打开了 path 的侧栏 */
function sidebarStory(
  name: string,
  path: string,
  tree?: LoadedTree,
  data = sidebarData(ALL),
): StoryObj {
  return {
    name,
    render: () => (
      <StoryRouter path={`/${PROJECT.id}${path}`} action={() => ({ kind: "done" })}>
        <SidebarProvider>
          <AppSidebar
            project={PROJECT}
            data={data}
            tree={tree}
            onNewCard={action("onNewCard")}
            onNewVersion={action("onNewVersion")}
            switcher={switcher(["blog"])}
          />
        </SidebarProvider>
      </StoryRouter>
    ),
  };
}

export const Overview = sidebarStory("现状", "");

export const NewCards = sidebarStory("收件箱有新来的卡", "", undefined, sidebarData(ALL, true));

export const Inbox = sidebarStory(
  "收件箱，打开以后没有圆点",
  "/inbox/C12",
  undefined,
  sidebarData(ALL, true),
);

/** 摆一个点开了项目卡片的侧栏, 没有 data 是库打不开, others 是能切换到的项目 */
function menuStory(data: SidebarData | undefined, others = ["shop-admin", "blog"]): StoryObj {
  return {
    render: () => (
      <StoryRouter path={`/${PROJECT.id}`} action={() => ({ kind: "done" })}>
        <SidebarProvider>
          <AppSidebar
            project={PROJECT}
            data={data}
            tree={undefined}
            onNewCard={action("onNewCard")}
            onNewVersion={action("onNewVersion")}
            switcher={switcher(others)}
          />
        </SidebarProvider>
      </StoryRouter>
    ),
    play: ({ canvas, userEvent }) => userEvent.click(canvas.getByRole("button", { name: /^shop/ })),
  };
}

export const AllFocused: StoryObj = { name: "全部聚焦", ...menuStory(sidebarData(ALL)) };

export const SomeFocused: StoryObj = {
  name: "聚焦几个",
  ...menuStory(sidebarData(["V3", "V2"])),
};

export const OneFocused: StoryObj = {
  name: "只聚焦一个，目标很长",
  ...menuStory(sidebarData(["V2"])),
};

export const NoVersions: StoryObj = { name: "没有没发布的版本", ...menuStory(NO_VERSIONS) };

export const NoOtherProjects: StoryObj = {
  name: "没有别的项目",
  ...menuStory(sidebarData(ALL), []),
};

export const ManyProjects: StoryObj = {
  name: "项目很多，名称很长",
  ...menuStory(sidebarData(ALL), [
    "blog",
    "notes",
    "把几个仓库里重复的脚手架、配置和发布脚本收到一起的内部工具",
    ...Array.from({ length: 12 }, (_, index) => `project-${index + 1}`),
  ]),
};

export const ZeroTasks: StoryObj = {
  name: "Task 是 0，不写数字",
  ...menuStory(NO_VERSIONS),
  play: undefined,
};

export const Unreadable: StoryObj = {
  name: "库打不开，第二行空着，没有数字",
  ...menuStory(undefined),
  play: undefined,
};

/** 摆侧栏和一页, 一开始收着, 点按钮、按 Cmd+B 能展开 */
function CollapsedPage() {
  const [open, setOpen] = useState(false);
  return (
    <PageFrameWithSidebar sidebarOpen={open} onSidebarOpenChange={setOpen}>
      <AppSidebar
        project={PROJECT}
        data={sidebarData(ALL)}
        tree={undefined}
        onNewCard={action("onNewCard")}
        onNewVersion={action("onNewVersion")}
        switcher={switcher(["blog"])}
      />
      <Page>
        <PageHeader>
          <PageHeaderTitle>{t("web.page.overview")}</PageHeaderTitle>
        </PageHeader>
      </Page>
    </PageFrameWithSidebar>
  );
}

export const Collapsed: StoryObj = {
  name: "收起，标题左边有展开的按钮",
  render: () => (
    <StoryRouter path={`/${PROJECT.id}`}>
      <CollapsedPage />
    </StoryRouter>
  ),
};

export const Settings = sidebarStory("设置", "/settings");

export const Card = sidebarStory("一张卡", "/cards/C118", card);

export const Spike = sidebarStory("一个 Spike，没有 Task", "/cards/C115", {
  kind: "card",
  id: "C115",
  type: "spike",
  title: "编辑看板的结构",
  materials: [file("讨论.md")],
  tasks: [],
});

export const CardDoc = sidebarStory("读文档", "/cards/C118/doc?path=/docs/讨论.md", card);

export const MissingDoc: StoryObj = {
  name: "文件不存在，鼠标停上去",
  render: () => (
    <Hovered>
      <StoryRouter path={`/${PROJECT.id}/cards/C118`}>
        <SidebarProvider>
          <AppSidebar
            project={PROJECT}
            data={sidebarData(ALL)}
            tree={card}
            onNewCard={action("onNewCard")}
            onNewVersion={action("onNewVersion")}
            switcher={switcher(["blog"])}
          />
        </SidebarProvider>
      </StoryRouter>
    </Hovered>
  ),
};

export const Task = sidebarStory("一个 Task，资料多", "/tasks/T246", {
  ...card,
  materials: [...card.materials, file("spec.md"), file("workflow.md")],
  openTask: {
    id: "T246",
    handoff: { path: "/docs/handoff.md", missing: false },
    implementation: { path: "/docs/implementation.md", missing: true },
  },
});

export const Project = sidebarStory("项目", "/project", project);

export const ReleasedVersion = sidebarStory("已发布的版本", "/versions/V1", {
  ...project,
  openVersion: "V1",
});

export const LongTree = sidebarStory("树放不下，使用文档和 GitHub 图标留在最底部", "/cards/C118", {
  ...card,
  tasks: Array.from({ length: 40 }, (_, index) => ({
    id: `T${index + 1}`,
    title: `第 ${index + 1} 个 Task`,
  })),
});

export const BrokenTree = sidebarStory("树读不出来", "/tasks/T246", {
  kind: "error",
  error: { kind: "invalidFile", file: "/docs/card.json", problems: [] },
});
