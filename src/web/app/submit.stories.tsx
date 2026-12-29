import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import type { Assignment } from "#core/domain/assignee.ts";
import type { Material } from "#core/domain/materials.ts";
import { type TaskState, taskStateName } from "#core/domain/task.ts";
import { t } from "#core/utils/i18n.ts";
import { MaterialDialog } from "./components/content-dialogs.tsx";
import { MaterialList } from "./components/material-list.tsx";
import { FinishDialog } from "./components/state-dialogs.tsx";
import { showDone } from "./components/toasts.tsx";
import type { FilledMaterial } from "./edit-request.ts";
import { useDialogSubmit, useSortSubmit } from "./submit.ts";
import type { SubmitResult } from "./submit-result.ts";
import { Button } from "./ui/button.tsx";
import { Toaster } from "./ui/sonner.tsx";
import { StoryRouter } from "./ui/story.tsx";

export default { title: "提交/先比对" } satisfies Meta;

const subagent: Assignment = { assignee: "subagent", result: null };

/** 摆一个验证中的 Task, 点「完成」提交 */
function VerifyingTask() {
  const { dialog, submit } = useDialogSubmit<null, { state: TaskState }>({
    notAllowed: ({ state }) =>
      state === "verifying"
        ? undefined
        : t("web.toast.now", { id: "T358", state: taskStateName(state) }),
    onDone: () =>
      showDone(
        t("web.toast.moved", {
          id: "T358",
          from: taskStateName("verifying"),
          to: taskStateName("done"),
        }),
      ),
  });
  return (
    <>
      <Toaster />
      <Button onClick={() => dialog.onOpenChange(true)}>{t("web.dialog.finish.submit")}</Button>
      <FinishDialog
        control={dialog}
        id="T358"
        kind="task"
        assignment={subagent}
        step="verify"
        onConfirm={(conclusion) => submit({ conclusion })}
      />
    </>
  );
}

/** 依次返回几个结果, 最后一个一直用 */
function replies(...results: SubmitResult[]) {
  let calls = 0;
  return () => results[Math.min(calls++, results.length - 1)] as SubmitResult;
}

export const StillAllowed: StoryObj = {
  name: "状态变了还能做：弹框留着，再确认一次就执行",
  render: () => (
    <StoryRouter
      action={replies(
        { kind: "changed", now: { state: "verifying" } },
        { kind: "done", value: null },
      )}
    >
      <VerifyingTask />
    </StoryRouter>
  ),
};

export const NotAllowed: StoryObj = {
  name: "状态变了不能做：弹框关掉",
  render: () => (
    <StoryRouter action={replies({ kind: "changed", now: { state: "doing" } })}>
      <VerifyingTask />
    </StoryRouter>
  ),
};

export const NotFound: StoryObj = {
  name: "整个不在了：弹框关掉",
  render: () => (
    <StoryRouter action={replies({ kind: "gone", id: "T358" })}>
      <VerifyingTask />
    </StoryRouter>
  ),
};

export const Refused: StoryObj = {
  name: "规则不让做：弹框留着，写出原因",
  render: () => (
    <StoryRouter
      action={replies({
        kind: "refused",
        reason: t("common.refusalFact.devCardFirst", {
          card: "C149",
          state: "validating",
          can: t("task.can.finish"),
        }),
      })}
    >
      <VerifyingTask />
    </StoryRouter>
  ),
};

const before: Material[] = [
  { source: "/docs/讨论.md" },
  { source: "/docs/组件树.md", description: "设计和现状的差别，核对时用", tag: "设计" },
  { source: "https://claude.ai/artifact/x", description: "设计系统第 7 节" },
];
const after: Material[] = [{ source: "/docs/新加的.md", description: "别处刚加的" }, ...before];

const list = (materials: Material[]) => materials.map((each) => ({ ...each, missing: false }));

/** 摆一列资料, 提交时带上正在改的那一条 */
function Materials({ latest }: { latest: () => Material[] }) {
  const materials = latest();
  // 记下这一条原来的内容, 不记第几条: 别处改过以后位置会变
  const [editing, setEditing] = useState<Material>();
  const { dialog, submit } = useDialogSubmit({ subject: "materials" });
  const { items, onMove } = useSortSubmit(
    list(materials),
    ({ from, to }) => ({ item: materials[from] as Material, to }),
    { subject: "materials" },
  );
  const open = (material: Material | undefined) => {
    setEditing(material);
    dialog.onOpenChange(true);
  };
  return (
    <>
      <Toaster />
      <MaterialList
        owner="/abcdef01/cards/C118"
        materials={items}
        actions={{ onMove, onEdit: (index) => open(items[index]), onDelete: () => {} }}
      />
      <Button variant="outline" onClick={() => open(undefined)}>
        {t("web.dialog.add")}
      </Button>
      <MaterialDialog
        control={dialog}
        kind="materials"
        material={editing}
        onChooseFile={async () => ({ kind: "chosen", path: "/docs/spec.md" })}
        onConfirm={(material) => submit({ item: editing ?? null, material })}
      />
    </>
  );
}

/** 描述示例里的一次提交: 添加、编辑带填好的内容, 拖动带新位置 */
type Sent = { item: Material | null; material: FilledMaterial } | { item: Material; to: number };

/** 把一次提交写进列表 */
function save(materials: Material[], sent: Sent): Material[] {
  const place = materials.findIndex(({ source }) => source === sent.item?.source);
  if ("to" in sent) return materials.toSpliced(place, 1).toSpliced(sent.to, 0, sent.item);
  return sent.item ? materials.with(place, sent.material) : [...materials, sent.material];
}

/** 摆一列资料, 第一次提交时发现别处改过, 列表跟着换成 changed 返回的 */
function StaleMaterials({
  first,
  changed,
}: {
  first: SubmitResult;
  changed: (item: Material | null) => Material[];
}) {
  const [reply] = useState(() => replies(first, { kind: "done", value: null }));
  const [latest] = useState(() => ({ materials: before }));
  return (
    <StoryRouter
      action={async ({ request }) => {
        const sent: Sent = await request.json();
        // 留出时间看清放下以后先换成新顺序
        await new Promise((resolve) => setTimeout(resolve, 600));
        const result = reply();
        latest.materials =
          result.kind === "done" ? save(latest.materials, sent) : changed(sent.item);
        return result;
      }}
    >
      <Materials latest={() => latest.materials} />
    </StoryRouter>
  );
}

export const ContentChanged: StoryObj = {
  name: "资料变了：编辑时弹框留着，拖动时换成最新的列表",
  render: () => <StaleMaterials first={{ kind: "changed", now: after }} changed={() => after} />,
};

export const ItemGone: StoryObj = {
  name: "要改的那一条不在了：弹框关掉",
  render: () => (
    <StaleMaterials
      first={{ kind: "gone" }}
      changed={(item) => before.filter(({ source }) => source !== item?.source)}
    />
  ),
};
