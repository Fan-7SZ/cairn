import type { Meta, StoryObj } from "@storybook/react-vite";
import { type ReactNode, useState } from "react";
import { action } from "storybook/actions";
import type { Item } from "#core/domain/items.ts";
import type { Material } from "#core/domain/materials.ts";
import { t } from "#core/utils/i18n.ts";
import type { FilledItem, FilledMaterial } from "../edit-request.ts";
import { useDialogSubmit } from "../submit.ts";
import type { SubmitResult } from "../submit-result.ts";
import { Toaster } from "../ui/sonner.tsx";
import { StoryRouter } from "../ui/story.tsx";
import type { ItemKind, MaterialKind } from "./content-dialogs.tsx";
import { ItemSection, MaterialSection, type SectionEdit } from "./content-sections.tsx";

export default { title: "页面/整节" } satisfies Meta;

const OWNER = "/abcdef01/cards/C118";
// 真有的文件: 条目里写到的, 和假的选文件窗口选中的
const FILES = ["/docs/组件树.md", "/Users/me/煮啥/docs/spec.md"];

/** 描述能做到哪一步: 全能改, 只能添加, 只能看 */
type Mode = "all" | "add" | "none";

/** 管一列存在这里的内容, 提交后换成新的; toItem 把填好的变成要存的 */
function useSaved<Old, Filled>(initial: Old[], mode: Mode, toItem: (filled: Filled) => Old) {
  const [items, setItems] = useState(initial);
  const placeOf = (old: Old) =>
    items.findIndex((item) => JSON.stringify(item) === JSON.stringify(old));
  const add = useDialogSubmit<{ filled: Filled }, unknown>({
    onDone: ({ filled }) => setItems([...items, toItem(filled)]),
  });
  const change = useDialogSubmit<{ old: Old; filled: Filled }, unknown>({
    onDone: ({ old, filled }) => setItems(items.with(placeOf(old), toItem(filled))),
  });
  const remove = useDialogSubmit<{ old: Old }, unknown>({
    onDone: ({ old }) => setItems(items.toSpliced(placeOf(old), 1)),
  });
  const send = (submit: typeof add.submit, name: string, payload: object) => {
    action(name)(payload);
    submit(JSON.stringify(payload));
  };
  const edit: SectionEdit<Old, Filled> = {
    onChooseFile: async () => ({ kind: "chosen", path: "/Users/me/煮啥/docs/spec.md" }),
    add: { control: add.dialog, onSubmit: (filled) => send(add.submit, "add", { filled }) },
    change:
      mode === "all"
        ? {
            edit: {
              control: change.dialog,
              onSubmit: (old, filled) => send(change.submit, "edit", { old, filled }),
            },
            remove: {
              control: remove.dialog,
              onSubmit: (old) => send(remove.submit, "remove", { old }),
            },
            onMove: (from, to) => {
              action("onMove")(from, to);
              setItems(items.toSpliced(from, 1).toSpliced(to, 0, items[from] as Old));
            },
          }
        : undefined,
  };
  return { items, edit: mode === "none" ? undefined : edit };
}

/** 资料这一节锁上的原因 */
function materialLock(mode: Mode): string | undefined {
  switch (mode) {
    case "all":
      return undefined;
    case "add":
      return t("web.lock.doneAddOnly");
    case "none":
      return t("web.lock.locked");
  }
}

/** 去掉没填的 */
function toMaterial({ source, description, tag }: FilledMaterial): Material {
  return { source, ...(description && { description }), ...(tag && { tag }) };
}

function toItem({ text, tag }: FilledItem): Item {
  return tag ? { text, tag } : text;
}

function SavedMaterials({
  kind,
  initial,
  mode,
}: {
  kind?: MaterialKind;
  initial: Material[];
  mode: Mode;
}) {
  const { items, edit } = useSaved(initial, mode, toMaterial);
  return (
    <MaterialSection
      kind={kind}
      owner={OWNER}
      materials={items.map((item) => ({ ...item, missing: false }))}
      edit={edit}
      lock={materialLock(mode)}
    />
  );
}

function SavedItems({
  initial,
  mode,
  ...props
}: {
  kind: ItemKind;
  initial: Item[];
  mode: Mode;
  lock?: string;
  note?: string;
}) {
  return (
    <ItemSection owner={OWNER} files={FILES} {...useSaved(initial, mode, toItem)} {...props} />
  );
}

/** 摆一节, first 是第一次提交的结果, 之后都保存成功 */
function Saving({ first, children }: { first?: SubmitResult; children: ReactNode }) {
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
      {children}
    </StoryRouter>
  );
}

const materials: Material[] = [
  { source: "/docs/重复清单.md", tag: "调研", description: "哪些地方写了同样的东西" },
  { source: "/docs/讨论.md" },
  { source: "/docs/组件树.md", tag: "设计" },
  { source: "/docs/输出比对.md", tag: "验收" },
  { source: "https://claude.ai/artifact/x", tag: "设计", description: "设计系统（C68）" },
  { source: "/docs/组件树评估.md", tag: "调研" },
  { source: "/docs/compare.sh", tag: "验收" },
  { source: "/docs/手测清单.md" },
  { source: "/docs/组件截图.png" },
];

const productDocs: Material[] = [
  { source: "/docs/product/product_description.md", tag: "产品" },
  { source: "/docs/product/spec.md", tag: "规则" },
  { source: "/docs/product/workflow.md", tag: "规则" },
  { source: "/docs/product/storage.md" },
  { source: "/docs/product/web_ui.md", tag: "界面" },
  { source: "https://claude.ai/artifact/y", description: "代码架构" },
];

const items: Item[] = [
  "测试全过，现有测试文件一行不改（两种例外）",
  { tag: "手测", text: "对照 /docs/组件树.md 逐条核对" },
  "业务 view 里搜不到手写的分隔线、去空格、对齐",
  ...Array.from({ length: 9 }, (_, index) => `第 ${index + 4} 条验收标准`),
];

export const Seven: StoryObj = {
  name: "资料，七条",
  render: () => (
    <Saving>
      <SavedMaterials initial={materials.slice(0, 7)} mode="all" />
    </Saving>
  ),
};

export const Eight: StoryObj = {
  name: "资料，八条",
  render: () => (
    <Saving>
      <SavedMaterials initial={materials.slice(0, 8)} mode="all" />
    </Saving>
  ),
};

export const Nine: StoryObj = {
  name: "资料，九条",
  render: () => (
    <Saving>
      <SavedMaterials initial={materials} mode="all" />
    </Saving>
  ),
};

export const AddOnly: StoryObj = {
  name: "资料，只能添加",
  render: () => (
    <Saving>
      <SavedMaterials initial={materials.slice(0, 3)} mode="add" />
    </Saving>
  ),
};

export const ReadOnly: StoryObj = {
  name: "资料，只能看",
  render: () => (
    <Saving>
      <SavedMaterials initial={materials} mode="none" />
    </Saving>
  ),
};

export const None: StoryObj = {
  name: "资料，暂无",
  render: () => (
    <Saving>
      <SavedMaterials initial={[]} mode="all" />
    </Saving>
  ),
};

export const ProductDocs: StoryObj = {
  name: "产品层文档，六条",
  render: () => (
    <Saving>
      <SavedMaterials kind="productDocs" initial={productDocs} mode="all" />
    </Saving>
  ),
};

export const ProductDocsFive: StoryObj = {
  name: "产品层文档，五条",
  render: () => (
    <Saving>
      <SavedMaterials kind="productDocs" initial={productDocs.slice(0, 5)} mode="all" />
    </Saving>
  ),
};

export const Acceptance: StoryObj = {
  name: "验收标准，十二条",
  render: () => (
    <Saving>
      <SavedItems kind="acceptance" initial={items} mode="all" />
    </Saving>
  ),
};

export const Verification: StoryObj = {
  name: "验证方式，只能看",
  render: () => (
    <Saving>
      <SavedItems
        kind="verification"
        initial={items.slice(0, 3)}
        mode="none"
        lock={t("web.lock.done")}
      />
    </Saving>
  ),
};

export const Criteria: StoryObj = {
  name: "怎样算达成，暂无",
  render: () => (
    <Saving>
      <SavedItems kind="criteria" initial={[]} mode="all" />
    </Saving>
  ),
};

export const Verified: StoryObj = {
  name: "怎样算达成，版本已确认",
  render: () => (
    <Saving>
      <SavedItems
        kind="criteria"
        initial={items.slice(0, 3)}
        mode="none"
        lock={t("web.lock.verified")}
        note={t("web.lock.verified")}
      />
    </Saving>
  ),
};

export const Changed: StoryObj = {
  name: "资料，第一次编辑时已被别处改过",
  render: () => (
    <Saving first={{ kind: "changed", now: null }}>
      <SavedMaterials initial={materials.slice(0, 3)} mode="all" />
    </Saving>
  ),
};
