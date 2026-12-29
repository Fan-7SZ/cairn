import type { Meta, StoryObj } from "@storybook/react-vite";
import { type ComponentProps, useState } from "react";
import { t } from "#core/utils/i18n.ts";
import { useDialogSubmit } from "../submit.ts";
import type { SubmitResult } from "../submit-result.ts";
import { PageHeader, PageHeaderBar, PageHeaderId } from "../ui/page-header.tsx";
import { Toaster } from "../ui/sonner.tsx";
import { StoryRouter } from "../ui/story.tsx";
import { EditableDescription, EditableTitle } from "./inline-edit.tsx";

export default { title: "页面/原地改" } satisfies Meta;

const TITLE = "设计系统补齐语义组件，业务视图不再用 Box 自己拼";
const SHORT = "照 shadcn 的组合写法补齐语义组件。";
const LONG =
  "在 render/views/shared 照 shadcn 的组合写法补齐语义组件，shared 只放容器（根加子标签）和外观单元，不认识业务：Board 一族，拆成子标签的 Section、List / ListItem 一族（照 shadcn 的 Item：ListItem 横排，编号、Id 这些直接写在前面，ListItemContent 竖排占满剩下的宽，ListItemTitle 是其中一行字；编号当正文由业务写；项之间的分隔线由 List 画）、SelectBar、Hint、Notice。业务视图不再直接写 Box，页面里看不到手写的分隔线、去空格、对齐。\n\n窗口窄的时候这段话占的行数会变多，拖动窗口的边可以看到「展开」跟着出现、消失。";

/** 管一段存在这里的文字, 提交后换成新的 */
function useSaved(initial: string) {
  const [value, setValue] = useState(initial);
  const { dialog: control, submit } = useDialogSubmit<{ text: string }, unknown>({
    onDone: ({ text }) => setValue(text),
  });
  return { value, edit: { control, onSave: (text: string) => submit({ text }) } };
}

function SavedTitle({
  initial,
  kind,
}: {
  initial: string;
  kind: ComponentProps<typeof EditableTitle>["kind"];
}) {
  return <EditableTitle kind={kind} {...useSaved(initial)} />;
}

function SavedDescription({
  initial,
  kind,
}: {
  initial: string;
  kind: ComponentProps<typeof EditableDescription>["kind"];
}) {
  return <EditableDescription kind={kind} {...useSaved(initial)} />;
}

/** 摆一张卡片的页头, 两处都能改; first 是第一次提交的结果, 之后都保存成功 */
function CardHeader({ description, first }: { description: string; first?: SubmitResult }) {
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
      <PageHeader>
        <PageHeaderBar>
          <PageHeaderId>C118</PageHeaderId>
        </PageHeaderBar>
        <SavedTitle initial={TITLE} kind="title" />
        <SavedDescription initial={description} kind="description" />
      </PageHeader>
    </StoryRouter>
  );
}

export const Card: StoryObj = {
  name: "卡片的标题和描述",
  render: () => <CardHeader description={SHORT} />,
};

export const Long: StoryObj = {
  name: "描述很长",
  render: () => <CardHeader description={LONG} />,
};

export const ThreeLines: StoryObj = {
  name: "描述正好三行",
  render: () => <CardHeader description={"第一行\n第二行\n第三行"} />,
};

export const FourLines: StoryObj = {
  name: "描述四行",
  render: () => <CardHeader description={"第一行\n第二行\n第三行\n第四行"} />,
};

export const Empty: StoryObj = {
  name: "没有描述",
  render: () => <CardHeader description="" />,
};

export const Project: StoryObj = {
  name: "项目的名称和描述",
  render: () => (
    <StoryRouter action={async ({ request }) => ({ kind: "done", value: await request.json() })}>
      <PageHeader>
        <SavedTitle initial="煮啥" kind="projectName" />
        <SavedDescription initial="帮人决定今天做什么菜" kind="description" />
      </PageHeader>
    </StoryRouter>
  ),
};

export const Goal: StoryObj = {
  name: "版本的目标，没有填",
  render: () => (
    <StoryRouter action={async ({ request }) => ({ kind: "done", value: await request.json() })}>
      <SavedDescription initial="" kind="goal" />
    </StoryRouter>
  ),
};

export const ReadOnly: StoryObj = {
  name: "不能改",
  render: () => (
    <PageHeader>
      <EditableTitle kind="title" value={TITLE} lock={t("web.lock.done")} />
      <EditableDescription kind="description" value={LONG} />
      <EditableDescription kind="goal" value="" />
    </PageHeader>
  ),
};

/** 摆一个已确认版本的大标题和目标 */
function VerifiedGoal({ goal }: { goal: string }) {
  const verified = t("web.lock.verified");
  return (
    <PageHeader>
      <EditableTitle kind="title" value="V2" lock={verified} />
      <EditableDescription kind="goal" value={goal} note={verified} />
    </PageHeader>
  );
}

export const Verified: StoryObj = {
  name: "版本已确认",
  render: () => <VerifiedGoal goal={SHORT} />,
};

export const VerifiedEmpty: StoryObj = {
  name: "版本已确认，没有目标",
  render: () => <VerifiedGoal goal="" />,
};

export const VerifiedThreeLines: StoryObj = {
  name: "版本已确认，目标正好三行",
  render: () => <VerifiedGoal goal={"第一行\n第二行\n第三行"} />,
};

export const VerifiedLong: StoryObj = {
  name: "版本已确认，目标很长",
  render: () => <VerifiedGoal goal={LONG} />,
};

export const Changed: StoryObj = {
  name: "第一次保存时已被别处改过",
  render: () => <CardHeader description={SHORT} first={{ kind: "changed", now: null }} />,
};

export const Refused: StoryObj = {
  name: "第一次保存时规则不让改",
  render: () => (
    <CardHeader
      description={SHORT}
      first={{
        kind: "refused",
        reason: t("common.refusalFact.devCardFirst", {
          card: "C149",
          state: "validating",
          can: t("task.can.finish"),
        }),
      }}
    />
  ),
};
