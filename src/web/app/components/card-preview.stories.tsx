import type { Meta, StoryObj } from "@storybook/react-vite";
import { action } from "storybook/actions";
import type { PoolListRow, RowVersion } from "#core/services/web-lists.ts";
import { t } from "#core/utils/i18n.ts";
import { poolShape } from "../pool-list.ts";
import { StoryRouter } from "../ui/story.tsx";
import { CardPreview, type PreviewedCard } from "./card-preview.tsx";
import { ListPage } from "./list-page.tsx";
import type { ListedMaterial } from "./material-list.tsx";
import { PoolTable } from "./pool-table.tsx";

export default { title: "页面/卡片的预览", parameters: { layout: "fullscreen" } } satisfies Meta;

const core = { id: "E1", name: "数据与规则核心" };
const views = { id: "E4", name: "视图" };
const skills = { id: "E6", name: "skill优化" };
const v2: RowVersion = { kind: "unreleased", id: "V2", type: "y" };

function row(id: string, title: string, more: Partial<PoolListRow>): PoolListRow {
  return {
    id,
    title,
    type: "spike",
    state: "exploring",
    delayed: false,
    assignment: null,
    epic: null,
    version: { kind: "product" },
    blockers: [],
    links: [],
    ...more,
  };
}

const TITLE = "设计系统补齐语义组件，业务视图不再用 Box 自己拼";

const rows: PoolListRow[] = [
  row("C90", "文件监控：CLI 和以后的 web UI 怎么感知、处理外部改动", { epic: core }),
  row("C118", TITLE, {
    epic: views,
    type: "debt",
    state: "validating",
    assignment: { assignee: "user", result: "passed" },
    version: v2,
    blockers: ["C117"],
    links: ["C117", "C104", "C68"],
  }),
  row("C1", "status：我现在该做什么", {
    epic: views,
    type: "story",
    state: "pool",
    delayed: true,
    version: null,
  }),
  row("C113", "交接单里写进了没和用户讨论过的设计，怎么避免", { epic: skills }),
  row("C143", "web UI 前期：技术方案、设计方式和设计系统", {}),
];

function material(tag: string | undefined, source: string, description?: string): ListedMaterial {
  return { source, tag, description, missing: false };
}

const validating: PreviewedCard = {
  id: "C118",
  type: "debt",
  state: "validating",
  delayed: false,
  assignment: { assignee: "user", result: "passed" },
  version: { id: "V2", label: "V2" },
  title: TITLE,
  description:
    "在 render/views/shared 照 shadcn 的组合写法补齐语义组件，shared 只放容器（根加子标签）和外观单元，不认识业务：Board 一族、拆成子标签的 Section、List / ListItem 一族（照 shadcn 的 Item：ListItem 横排，编号、Id 这些直接写在前面，ListItemContent 占满剩下的宽度）。业务视图只拼这些组件，不再自己用 Box 排版。",
  materials: [
    material("调研", "/work/重复清单.md"),
    material(undefined, "/work/讨论.md"),
    material("设计", "/work/组件树.md"),
    material("验收", "/work/输出比对.md"),
    material("设计", "https://claude.ai/design/68", "设计系统（C68）"),
    material("调研", "/work/组件树评估.md"),
    material("验收", "/work/compare.sh"),
  ],
  acceptance: [
    "测试全过，现有测试文件一行不改（两种例外）",
    "/work/输出比对.md",
    "业务 view 里搜不到手写的分隔线、去空格、对齐",
  ],
  files: ["/work/输出比对.md"],
  tasks: [
    { id: "T201", title: "容器和外观单元", state: "done" },
    { id: "T202", title: "业务视图换成新的组件", state: "verifying" },
  ],
  epic: views,
  epics: [core, views, skills],
  blockedBy: [{ kind: "card", id: "C117", title: "树形连线", state: "done" }],
  dependents: [],
  links: [
    { kind: "card", id: "C117", title: "树形连线", state: "done" },
    { kind: "card", id: "C104", title: "看板的按键", state: "done" },
    { kind: "card", id: "C68", title: "设计系统", state: "done" },
  ],
  access: { can: "all" },
};

/** 摆一页卡片列表, 右边是 card 的预览 */
function Previewed({ card }: { card: PreviewedCard }) {
  return (
    <StoryRouter path={`/abcdef01/pool?preview=${card.id}`}>
      <ListPage
        title={t("web.page.pool")}
        shape={poolShape({ rows, epics: [core, views, skills], focused: ["V2"] })}
        rows={rows}
        empty={t("web.project.noCards")}
        noMatch={t("web.lists.noMatchedCards")}
        preview={card}
        previewWidth={50}
        renderPreview={(shown) => <CardPreview card={shown} onClose={action("onClose")} />}
      >
        {(grouped) => <PoolTable {...grouped} />}
      </ListPage>
    </StoryRouter>
  );
}

export const Validating: StoryObj = {
  name: "确认中的技术债",
  render: () => <Previewed card={validating} />,
};

export const Spike: StoryObj = {
  name: "Spike，没有验收标准和 Task",
  render: () => (
    <Previewed
      card={{
        ...validating,
        id: "C113",
        type: "spike",
        state: "exploring",
        assignment: null,
        version: "product",
        title: "交接单里写进了没和用户讨论过的设计，怎么避免",
        description: "",
        epic: skills,
        blockedBy: [],
      }}
    />
  ),
};

export const Done: StoryObj = {
  name: "已完成，只能加资料，列表里没有这一行",
  render: () => (
    <Previewed
      card={{ ...validating, id: "C110", state: "done", access: { can: "add", lock: "done" } }}
    />
  ),
};
