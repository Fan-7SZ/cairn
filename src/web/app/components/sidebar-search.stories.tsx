import type { Meta, StoryObj } from "@storybook/react-vite";
import { PlusIcon } from "lucide-react";
import { action } from "storybook/actions";
import type { ObjectBrief } from "#core/services/related.ts";
import type { SearchData } from "#core/services/web-lists.ts";
import { t } from "#core/utils/i18n.ts";
import type { LoadedSearch } from "../search.ts";
import { IconButton } from "../ui/button.tsx";
import { SidebarProvider } from "../ui/sidebar.tsx";
import { SidebarActions, SidebarFrame, SidebarTop } from "../ui/sidebar-parts.tsx";
import { StoryRouter } from "../ui/story.tsx";
import { SearchBox } from "./sidebar-search.tsx";

export default { title: "页面/侧栏搜索", parameters: { layout: "fullscreen" } } satisfies Meta;

const DATA: SearchData = {
  objects: [
    { kind: "card", id: "C31", title: "V2 的范围和目标", state: "inbox" },
    {
      kind: "card",
      id: "C30",
      title: "V2 要补的几页网页，卡片、Task 和设置都要有",
      state: "developing",
    },
    { kind: "card", id: "C14", title: "V2 的命令行输出", state: "done" },
    { kind: "card", id: "C8", title: "V2 不做的几件事", state: "dropped" },
    ...Array.from(
      { length: 40 },
      (_, index): ObjectBrief => ({
        kind: "task",
        id: `T${40 - index}`,
        title: index === 20 ? "补齐 V2 网页上还缺的几页" : `第 ${40 - index} 步`,
        state: index < 3 ? "todo" : index < 6 ? "doing" : "done",
      }),
    ),
  ],
  versions: [
    { id: "V4", number: null, state: "open" },
    { id: "V3", number: null, goal: "修几个问题", state: "verified" },
    {
      id: "V2",
      number: null,
      goal: "进一步完善 cli 界面和交互逻辑，补齐网页上还缺的几页",
      state: "open",
    },
    { id: "V1", number: "0.1.0", goal: "一个初步 cairn 版本", state: "released" },
  ],
};

/** 摆一个搜了 query 的侧栏 */
function searchStory(
  query: string,
  loaded = (): LoadedSearch => ({ kind: "data", data: DATA }),
): StoryObj {
  return {
    render: () => (
      <StoryRouter>
        <SidebarProvider>
          <SidebarFrame>
            <SidebarTop>
              <SidebarActions>
                <SearchBox
                  loaded={loaded()}
                  onFocus={action("onFocus")}
                  onType={action("onType")}
                  onOpen={action("onOpen")}
                />
                <IconButton variant="outline" aria-label={t("web.sidebar.newCard")}>
                  <PlusIcon />
                </IconButton>
              </SidebarActions>
            </SidebarTop>
          </SidebarFrame>
        </SidebarProvider>
      </StoryRouter>
    ),
    play: async ({ canvas, userEvent }) => {
      if (query !== "") await userEvent.type(canvas.getByRole("combobox"), query);
    },
  };
}

export const Default: StoryObj = { name: "没有点进去", ...searchStory("") };

export const Groups: StoryObj = { name: "分组的结果", ...searchStory("网页") };

export const ExactId: StoryObj = { name: "编号排第一", ...searchStory("v2") };

export const VersionNumber: StoryObj = { name: "用版本号搜", ...searchStory("0.1.0") };

export const Many: StoryObj = { name: "结果多", ...searchStory("T") };

export const NoResult: StoryObj = { name: "没有结果", ...searchStory("某个词") };

export const InvalidFile: StoryObj = {
  name: "有文件读不出来",
  ...searchStory("C14", () => ({
    kind: "error",
    error: {
      kind: "invalidFile",
      file: "/Users/me/shop/.cairn/cards/C8/card.json",
      problems: [
        { field: "title", message: t("common.json.empty") },
        {
          field: `acceptance ${t("common.json.item", { number: 2 })}`,
          message: t("common.json.empty"),
        },
      ],
    },
  })),
};

export const Unexpected: StoryObj = {
  name: "其他意外",
  ...searchStory("C14", () => ({
    kind: "error",
    error: { kind: "unexpected", message: "SqliteError: database disk image is malformed" },
  })),
};
