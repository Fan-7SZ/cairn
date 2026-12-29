import type { Meta, StoryObj } from "@storybook/react-vite";
import type { Assignment } from "#core/domain/assignee.ts";
import type { CardState } from "#core/domain/card.ts";
import type { PoolListRow, RowVersion } from "#core/services/web-lists.ts";
import { t } from "#core/utils/i18n.ts";
import { poolShape } from "../pool-list.ts";
import { StoryRouter } from "../ui/story.tsx";
import { ListPage } from "./list-page.tsx";
import { PoolTable } from "./pool-table.tsx";

export default { title: "页面/卡片列表", parameters: { layout: "fullscreen" } } satisfies Meta;

const core = { id: "E1", name: "数据与规则核心" };
const release = { id: "E3", name: "版本与发布，名称很长放不下的时候在这里省略" };
const v2: RowVersion = { kind: "unreleased", id: "V2", type: "y" };
const v3: RowVersion = { kind: "unreleased", id: "V3", type: "z" };

function card(
  id: string,
  title: string,
  state: CardState,
  more: Partial<PoolListRow> = {},
): PoolListRow {
  return {
    id,
    title,
    type: "story",
    state,
    delayed: false,
    assignment: null,
    epic: null,
    version: null,
    blockers: [],
    links: [],
    ...more,
  };
}

/** 造一张确认中的 */
function validating(id: string, title: string, assignment: Assignment | null): PoolListRow {
  return card(id, title, "validating", { epic: core, version: v2, assignment });
}

const rows: PoolListRow[] = [
  validating("C3", "没标过", null),
  validating("C12", "子 agent 正在核", { assignee: "subagent", result: null }),
  validating("C14", "核对通过", { assignee: "user", result: "passed" }),
  validating("C15", "核对没通过", { assignee: "user", result: "failed" }),
  card("C20", "导入时跳过重复的记录", "developing", {
    epic: core,
    version: v2,
    blockers: ["C5", "T1", "T2"],
  }),
  card(
    "C117",
    "从旧版本升级上来的项目，打开时先把缺的字段补齐，再把补了哪些写进升级记录，读不出来的单独列出来等人看，标题很长放不下的时候在这里省略，标题很长放不下的时候在这里省略",
    "discussing",
    { epic: release, type: "debt", version: v3 },
  ),
  card("C90", "文件监控：CLI 和 web UI 怎么感知外部改动", "exploring", {
    epic: release,
    type: "spike",
    version: { kind: "product" },
    links: ["C71", "C65"],
  }),
  card("C25", "版本号在哪里改", "ready", { epic: release, delayed: true }),
  card("C31", "导出的文件打不开", "refining", {
    type: "bug",
    links: ["C71", "C65", "C110", "C113"],
  }),
  card("C26", "修复版本里的，编号大也排在前面", "refining", { type: "bug", version: v3 }),
  card("C1", "我现在该做什么", "pool"),
  card("C2", "登录页", "done", { version: { kind: "released", id: "V1", number: "0.1.0" } }),
  card("C4", "记住密码", "dropped"),
];
const openRows = rows.filter(({ state }) => state !== "done" && state !== "dropped");

/** 摆一页卡片列表, query 是网址里的参数 */
function Pool({ query = "", listed = openRows }: { query?: string; listed?: PoolListRow[] }) {
  return (
    <StoryRouter path={`/abcdef01/pool?${query}`}>
      <ListPage
        title={t("web.page.pool")}
        shape={poolShape({ rows: listed, epics: [core, release], focused: ["V3", "V2"] })}
        rows={listed}
        empty={t("web.project.noCards")}
        noMatch={t("web.lists.noMatchedCards")}
        preview={undefined}
        previewWidth={50}
        renderPreview={() => null}
      >
        {(grouped) => <PoolTable {...grouped} />}
      </ListPage>
    </StoryRouter>
  );
}

export const ByEpic: StoryObj = {
  name: "按分组，筛选没选",
  render: () => <Pool query="ended=1" listed={rows} />,
};

export const ByState: StoryObj = {
  name: "按状态",
  render: () => <Pool query="by=state&ended=1" listed={rows} />,
};

export const Filtered: StoryObj = {
  name: "选了几个筛选",
  render: () => <Pool query="state=validating&state=developing&version=V2" />,
};

export const MenuOpen: StoryObj = {
  name: "筛选的菜单展开",
  render: () => <Pool query="state=validating&state=developing" />,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: new RegExp(`^${t("web.property.state")}`) }),
    );
  },
};

export const Closed: StoryObj = {
  name: "收起一个分组",
  render: () => <Pool query="closed=E1" />,
};

export const Empty: StoryObj = { name: "没有卡片", render: () => <Pool listed={[]} /> };

export const NoMatch: StoryObj = {
  name: "筛选以后没有",
  render: () => <Pool query="state=validating&type=bug" />,
};
