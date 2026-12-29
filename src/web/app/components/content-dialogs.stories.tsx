import type { Meta, StoryObj } from "@storybook/react-vite";
import { type ReactNode, useState } from "react";
import { action } from "storybook/actions";
import { fireEvent, screen } from "storybook/test";
import { t } from "#core/utils/i18n.ts";
import type { DialogControl } from "../submit.ts";
import { Button } from "../ui/button.tsx";
import {
  CheckpointDialog,
  type ChooseFile,
  EpicDialog,
  type FileChoice,
  ItemDialog,
  MaterialDialog,
  RelationDialog,
  RemoveCheckpointDialog,
  RemoveItemDialog,
  RemoveMaterialDialog,
} from "./content-dialogs.tsx";
import type { PickableObject } from "./object-picker.tsx";

export default { title: "弹框/编辑" } satisfies Meta;

/** 摆一个开着的弹框和再打开它的按钮 */
function Opened({
  changed = false,
  children,
}: {
  changed?: boolean;
  children: (control: DialogControl) => ReactNode;
}) {
  const [open, setOpen] = useState(true);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        open
      </Button>
      {children({ open, onOpenChange: setOpen, changed, refused: undefined, done: false })}
    </>
  );
}

const confirmed = action("onConfirm");

/** 假装开着系统的窗口, 两秒后关掉; 弹框先关掉时算取消 */
function closesWith(choice: FileChoice): ChooseFile {
  return (signal) =>
    new Promise((resolve) => {
      setTimeout(resolve, 2000, choice);
      signal.addEventListener("abort", () => resolve({ kind: "canceled" }));
    });
}

const chooseFile = closesWith({ kind: "chosen", path: "/Users/me/煮啥/docs/spec.md" });
const cancelFile = closesWith({ kind: "canceled" });
const noWindow = closesWith({ kind: "unavailable" });

export const AddMaterial: StoryObj = {
  name: "弹框/添加资料",
  render: () => (
    <Opened>
      {(control) => (
        <MaterialDialog
          control={control}
          kind="materials"
          onChooseFile={chooseFile}
          onConfirm={confirmed}
        />
      )}
    </Opened>
  ),
};

export const EditMaterial: StoryObj = {
  name: "弹框/编辑资料，已被别处改过",
  render: () => (
    <Opened changed>
      {(control) => (
        <MaterialDialog
          control={control}
          kind="materials"
          material={{ source: "docs/product/spec.md", description: "第 5 节", tag: "原型" }}
          onChooseFile={chooseFile}
          onConfirm={confirmed}
        />
      )}
    </Opened>
  ),
};

export const EditProductDoc: StoryObj = {
  name: "弹框/编辑文档",
  render: () => (
    <Opened>
      {(control) => (
        <MaterialDialog
          control={control}
          kind="productDocs"
          material={{ source: "docs/product/spec.md", tag: "规则" }}
          onChooseFile={chooseFile}
          onConfirm={confirmed}
        />
      )}
    </Opened>
  ),
};

export const ChooseCanceled: StoryObj = {
  name: "选择文件/取消了",
  render: () => (
    <Opened>
      {(control) => (
        <MaterialDialog
          control={control}
          kind="materials"
          onChooseFile={cancelFile}
          onConfirm={confirmed}
        />
      )}
    </Opened>
  ),
};

export const ChooseUnavailable: StoryObj = {
  name: "选择文件/弹不出来",
  render: () => (
    <Opened>
      {(control) => (
        <MaterialDialog
          control={control}
          kind="materials"
          onChooseFile={noWindow}
          onConfirm={confirmed}
        />
      )}
    </Opened>
  ),
};

export const InsertUnavailable: StoryObj = {
  name: "插入文件/弹不出来",
  render: () => (
    <Opened>
      {(control) => (
        <ItemDialog
          control={control}
          kind="acceptance"
          item="对照组件树逐条核对"
          onChooseFile={noWindow}
          onConfirm={confirmed}
        />
      )}
    </Opened>
  ),
};

export const RemoveMaterial: StoryObj = {
  name: "弹框/删除资料",
  render: () => (
    <Opened>
      {(control) => (
        <RemoveMaterialDialog
          control={control}
          kind="materials"
          material={{ source: "/Users/me/煮啥/docs/spec.md" }}
          onConfirm={confirmed}
        />
      )}
    </Opened>
  ),
};

export const RemoveProductDoc: StoryObj = {
  name: "弹框/删除文档",
  render: () => (
    <Opened>
      {(control) => (
        <RemoveMaterialDialog
          control={control}
          kind="productDocs"
          material={{ source: "/Users/me/煮啥/docs/product/spec.md" }}
          onConfirm={confirmed}
        />
      )}
    </Opened>
  ),
};

export const RemoveItem: StoryObj = {
  name: "弹框/删除一条",
  render: () => (
    <Opened>
      {(control) => (
        <RemoveItemDialog
          control={control}
          kind="acceptance"
          item={{ tag: "手测", text: "对照 /docs/组件树.md 逐条核对" }}
          onConfirm={confirmed}
        />
      )}
    </Opened>
  ),
};

export const AddItem: StoryObj = {
  name: "弹框/添加一条",
  render: () => (
    <Opened>
      {(control) => (
        <ItemDialog
          control={control}
          kind="verification"
          onChooseFile={chooseFile}
          onConfirm={confirmed}
        />
      )}
    </Opened>
  ),
};

export const AddCriteria: StoryObj = {
  name: "弹框/添加怎样算达成",
  render: () => (
    <Opened>
      {(control) => (
        <ItemDialog
          control={control}
          kind="criteria"
          onChooseFile={chooseFile}
          onConfirm={confirmed}
        />
      )}
    </Opened>
  ),
};

export const EditItem: StoryObj = {
  name: "弹框/编辑一条",
  render: () => (
    <Opened>
      {(control) => (
        <ItemDialog
          control={control}
          kind="acceptance"
          item={{ tag: "手测", text: "对照 /docs/组件树.md 逐条核对" }}
          onChooseFile={chooseFile}
          onConfirm={confirmed}
        />
      )}
    </Opened>
  ),
};

export const AddCheckpoint: StoryObj = {
  name: "弹框/添加检查点",
  render: () => (
    <Opened>{(control) => <CheckpointDialog control={control} onConfirm={confirmed} />}</Opened>
  ),
};

export const EditCheckpoint: StoryObj = {
  name: "弹框/编辑检查点，已被别处改过",
  render: () => (
    <Opened changed>
      {(control) => (
        <CheckpointDialog control={control} checkpoint="手动回归" onConfirm={confirmed} />
      )}
    </Opened>
  ),
};

export const RemoveCheckpoint: StoryObj = {
  name: "弹框/删除检查点",
  render: () => (
    <Opened>
      {(control) => (
        <RemoveCheckpointDialog control={control} checkpoint="手动回归" onConfirm={confirmed} />
      )}
    </Opened>
  ),
};

const epics = [
  { id: "E1", name: "数据与规则核心" },
  { id: "E2", name: "Task 与检查" },
  { id: "E3", name: "版本与发布" },
  { id: "E4", name: "视图" },
  { id: "E5", name: "Agent 接入" },
  { id: "E6", name: "skill优化" },
];

export const EditEpic: StoryObj = {
  name: "弹框/编辑分组",
  render: () => (
    <Opened>
      {(control) => <EpicDialog control={control} epic="E4" epics={epics} onConfirm={confirmed} />}
    </Opened>
  ),
};

export const EpicChanged: StoryObj = {
  name: "弹框/编辑分组，已被别处改过",
  render: () => (
    <Opened changed>
      {(control) => (
        <EpicDialog control={control} epic={null} epics={epics} onConfirm={confirmed} />
      )}
    </Opened>
  ),
};

const rewrite: PickableObject = {
  kind: "card",
  id: "C117",
  title: "edit 看板按 C115 的结构重写",
  state: "done",
};

const objects = (): PickableObject[] => [
  { kind: "task", id: "T358", title: "手测清单改成版本编号", state: "doing" },
  {
    kind: "card",
    id: "C118",
    title: "设计系统补齐语义组件，业务视图不再用 Box 自己拼",
    state: "done",
  },
  rewrite,
  { kind: "card", id: "C115", title: "edit 看板架构难维护", state: "done" },
  {
    kind: "card",
    id: "C113",
    title: "交接单里写进了没和用户讨论过的设计，怎么避免",
    state: "exploring",
  },
  { kind: "card", id: "C112", title: "退回时写清能退到哪", state: "done" },
  { kind: "card", id: "C111", title: "列表的列宽", state: "done" },
  { kind: "card", id: "C110", title: "窄终端", state: "dropped" },
  { kind: "card", id: "C90", title: "文件监控：怎么感知、处理外部改动", state: "exploring" },
  { kind: "card", id: "C11", title: "新建 1.0.0 时提醒对照怎样算成功", state: "inbox" },
  {
    kind: "card",
    id: "C002",
    title: "某张卡的标题",
    state: "developing",
    blocked: t("common.store.blockCycle", {
      blocked: "C143",
      blocker: "C002",
      chain: "C002 ← C143 ← C002",
    }),
  },
  { kind: "card", id: "C003", title: "某张卡的标题", state: "discussing" },
];

export const EditBlockedBy: StoryObj = {
  name: "弹框/编辑依赖",
  render: () => (
    <Opened>
      {(control) => (
        <RelationDialog
          control={control}
          kind="blockedBy"
          related={[rewrite]}
          objects={objects()}
          onConfirm={confirmed}
        />
      )}
    </Opened>
  ),
};

export const BlockedByChanged: StoryObj = {
  name: "弹框/编辑依赖，已被别处改过",
  render: () => (
    <Opened changed>
      {(control) => (
        <RelationDialog
          control={control}
          kind="blockedBy"
          related={[rewrite]}
          objects={objects()}
          onConfirm={confirmed}
        />
      )}
    </Opened>
  ),
};

/** 打开后往搜索框里打一段字 */
function searching(word: string): StoryObj["play"] {
  return async () => {
    // 弹框画在画布外面
    const input = await screen.findByRole("combobox");
    await fireEvent.input(input, { target: { value: word }, inputType: "insertText" });
  };
}

export const Searching: StoryObj = {
  name: "弹框/编辑依赖，搜索",
  render: () => (
    <Opened>
      {(control) => (
        <RelationDialog
          control={control}
          kind="blockedBy"
          related={[]}
          objects={objects()}
          onConfirm={confirmed}
        />
      )}
    </Opened>
  ),
  play: searching("C11"),
};

export const Blocked: StoryObj = {
  ...Searching,
  name: "弹框/编辑依赖，有不能选的",
  play: searching("C00"),
};

export const EditLinks: StoryObj = {
  name: "弹框/编辑关联",
  render: () => (
    <Opened>
      {(control) => (
        <RelationDialog
          control={control}
          kind="links"
          related={[rewrite]}
          objects={objects()}
          onConfirm={confirmed}
        />
      )}
    </Opened>
  ),
};

export const AlreadyLinked: StoryObj = {
  ...EditLinks,
  name: "弹框/编辑关联，已经加过",
  play: searching("C117"),
};

export const NoResult: StoryObj = {
  ...EditLinks,
  name: "弹框/编辑关联，搜不到",
  play: searching("C999"),
};
