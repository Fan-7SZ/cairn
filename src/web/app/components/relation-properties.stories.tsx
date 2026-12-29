import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import type { ObjectBrief } from "#core/services/related.ts";
import { t } from "#core/utils/i18n.ts";
import { useDialogSubmit } from "../submit.ts";
import type { SubmitResult } from "../submit-result.ts";
import { PropertyAside, PropertyList } from "../ui/property-list.tsx";
import { Toaster } from "../ui/sonner.tsx";
import { StoryRouter } from "../ui/story.tsx";
import type { PickableObject } from "./object-picker.tsx";
import { DependentsProperty, EpicProperty, RelationProperty } from "./relation-properties.tsx";

export default {
  title: "页面/分组、依赖、关联",
  parameters: { layout: "fullscreen" },
} satisfies Meta;

const epics = [
  { id: "E1", name: "数据与规则核心" },
  { id: "E2", name: "Task 与检查" },
  { id: "E4", name: "视图" },
];

const objects: ObjectBrief[] = [
  { kind: "task", id: "T358", title: "手测清单改成版本编号", state: "doing" },
  { kind: "card", id: "C117", title: "edit 看板按 C115 的结构重写", state: "done" },
  { kind: "card", id: "C113", title: "交接单里写进了没讨论过的设计", state: "exploring" },
  { kind: "card", id: "C104", title: "列表的列宽", state: "done" },
  { kind: "card", id: "C90", title: "文件监控：怎么感知、处理外部改动", state: "exploring" },
];

const dependents: ObjectBrief[] = [
  { kind: "card", id: "C120", title: "标记谁在核", state: "developing" },
  { kind: "task", id: "T361", title: "补上缺的断言", state: "todo" },
  { kind: "card", id: "C119", title: "表头换行", state: "done" },
];

const manyDependents: ObjectBrief[] = [
  ...dependents,
  { kind: "task", id: "T362", title: "读出旧的记录", state: "doing" },
  { kind: "task", id: "T363", title: "写进新的格式", state: "verifying" },
  { kind: "card", id: "C1204", title: "导出成表格", state: "ready" },
  { kind: "card", id: "C1205", title: "按日期筛选", state: "dropped" },
  { kind: "task", id: "T1366", title: "删掉旧的写法", state: "todo" },
];

const byIds = (ids: string[]) =>
  ids.map((id) => objects.find((object) => object.id === id) as ObjectBrief);

/** 描述存在这里的分组、依赖和关联 */
type Saved = { epic: string | null; blockedBy: string[]; links: string[] };

/** 摆右侧几行, 提交后换成新的; elsewhere 是别处先加上的依赖 */
function Properties({
  initial,
  elsewhere,
  dependents,
}: {
  initial: Saved;
  elsewhere: string[];
  dependents: ObjectBrief[];
}) {
  const [saved, setSaved] = useState(initial);
  const save = {
    onDone: (change: Partial<Saved>) => setSaved((now) => ({ ...now, ...change })),
    // 真的页面这时会换成最新的
    notAllowed: () => {
      setSaved((now) => ({ ...now, blockedBy: [...now.blockedBy, ...elsewhere] }));
      return undefined;
    },
  };
  const epic = useDialogSubmit<Partial<Saved>, unknown>(save);
  const blockedBy = useDialogSubmit<Partial<Saved>, unknown>(save);
  const links = useDialogSubmit<Partial<Saved>, unknown>(save);
  const candidates = objects.map(
    (object): PickableObject =>
      object.id === "C90"
        ? {
            ...object,
            blocked: t("common.store.blockCycle", {
              blocked: "C118",
              blocker: "C90",
              chain: "C90 ← C118 ← C90",
            }),
          }
        : object,
  );
  return (
    <PropertyAside>
      <PropertyList>
        <EpicProperty
          epic={epics.find(({ id }) => id === saved.epic) ?? null}
          epics={epics}
          control={epic.dialog}
          onConfirm={(chosen) => epic.submit({ epic: chosen })}
        />
        <RelationProperty
          kind="blockedBy"
          related={byIds(saved.blockedBy)}
          objects={candidates}
          control={blockedBy.dialog}
          onEdit={() => blockedBy.dialog.onOpenChange(true)}
          onConfirm={(ids) => blockedBy.submit({ blockedBy: ids })}
        />
        <DependentsProperty dependents={dependents} />
        <RelationProperty
          kind="links"
          related={byIds(saved.links)}
          objects={objects}
          control={links.dialog}
          onEdit={() => links.dialog.onOpenChange(true)}
          onConfirm={(ids) => links.submit({ links: ids })}
        />
      </PropertyList>
    </PropertyAside>
  );
}

/** 摆一页, first 是第一次提交的结果, 之后都保存成功 */
function Saving({
  first,
  elsewhere = [],
  dependents = [],
  initial = { epic: "E4", blockedBy: ["C117", "C104"], links: ["C117", "C104", "T358"] },
}: {
  first?: SubmitResult;
  elsewhere?: string[];
  dependents?: ObjectBrief[];
  initial?: Saved;
}) {
  const [saves] = useState(() => ({ count: 0 }));
  return (
    <StoryRouter
      action={async ({ request }) => {
        saves.count++;
        if (first && saves.count === 1) return first;
        return { kind: "done", value: await request.json() };
      }}
    >
      <Toaster />
      <Properties initial={initial} elsewhere={elsewhere} dependents={dependents} />
    </StoryRouter>
  );
}

export const Filled: StoryObj = {
  name: "都有",
  render: () => <Saving dependents={dependents} />,
};

export const ManyDependents: StoryObj = {
  name: "被依赖的很多，折行",
  render: () => <Saving dependents={manyDependents} />,
};

export const NoDependents: StoryObj = { name: "没有被依赖", render: () => <Saving /> };

export const None: StoryObj = {
  name: "都没有",
  render: () => <Saving initial={{ epic: null, blockedBy: [], links: [] }} />,
};

export const Changed: StoryObj = {
  name: "第一次保存时，别处已经加了一条依赖",
  render: () => <Saving first={{ kind: "changed", now: null }} elsewhere={["C113"]} />,
};

export const Refused: StoryObj = {
  name: "第一次保存时，其中一条会互相挡住",
  render: () => (
    <Saving
      first={{
        kind: "refused",
        reason: t("common.store.blockCycle", {
          blocked: "C118",
          blocker: "C113",
          chain: "C113 ← C118 ← C113",
        }),
      }}
    />
  ),
};
