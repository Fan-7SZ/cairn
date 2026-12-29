import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { action } from "storybook/actions";
import { fireEvent, screen } from "storybook/test";
import type { Assignment } from "#core/domain/assignee.ts";
import type { VersionType } from "#core/domain/version.ts";
import { t } from "#core/utils/i18n.ts";
import type { DialogControl } from "../submit.ts";
import { PropertyAside, PropertyList } from "../ui/property-list.tsx";
import type { Edit } from "./inline-edit.tsx";
import { VersionStateBadge } from "./state-badge.tsx";
import { CheckProperty, StateProperty } from "./state-properties.tsx";
import {
  BuildProperty,
  GitTagProperty,
  ProgressProperty,
  ReleaseDateProperty,
  VersionNumberProperty,
  VersionTypeProperty,
} from "./version-properties.tsx";

export default {
  title: "页面/版本的右侧一列",
  parameters: { layout: "fullscreen" },
} satisfies Meta;

type Recorded = { build?: string; tag?: string };

/** 管一个存在这里的值和它的小框 */
function useRecord(initial: string): { value: string; edit: Edit } {
  const [value, setValue] = useState(initial);
  const [open, setOpen] = useState(false);
  const onSave = (next: string) => {
    action("onSave")(next);
    setValue(next);
    setOpen(false);
  };
  const control = {
    open,
    onOpenChange: setOpen,
    changed: false,
    refused: undefined,
    done: false,
  };
  return { value, edit: { control, onSave } };
}

/** 摆构建号、git 标签两行 */
function Records({ build = "", tag = "" }: Recorded) {
  const built = useRecord(build);
  const tagged = useRecord(tag);
  return (
    <>
      <BuildProperty build={built.value} edit={built.edit} />
      <GitTagProperty tag={tagged.value} edit={tagged.edit} />
    </>
  );
}

/** 摆没发布的一列 */
function Unreleased({
  state = "open",
  hasStory = false,
  ended,
  total,
  ...record
}: Recorded & { state?: "open" | "verified"; hasStory?: boolean; ended: number; total: number }) {
  const [type, setType] = useState<VersionType>("y");
  return (
    <PropertyAside>
      <PropertyList>
        <StateProperty>
          <VersionStateBadge state={state} />
        </StateProperty>
        <VersionTypeProperty type={type} hasStory={hasStory} onSelect={setType} />
        <VersionNumberProperty number={null} />
        <ProgressProperty ended={ended} total={total} />
        <Records {...record} />
      </PropertyList>
    </PropertyAside>
  );
}

/** 摆已发布的一列 */
function Released(record: Recorded) {
  return (
    <PropertyAside>
      <PropertyList>
        <StateProperty>
          <VersionStateBadge state="released" />
        </StateProperty>
        <VersionNumberProperty number="0.1.0" />
        <ReleaseDateProperty at="2026-10-19T08:00:00.000Z" />
        <Records {...record} />
      </PropertyList>
    </PropertyAside>
  );
}

export const Open: StoryObj = {
  name: "没发布，构建号和标签没填",
  render: () => <Unreleased ended={93} total={94} />,
};

export const NoCards: StoryObj = {
  name: "没发布，没有卡片",
  render: () => <Unreleased ended={0} total={0} />,
};

export const Verified: StoryObj = {
  name: "已确认，填了构建号和标签",
  render: () => <Unreleased state="verified" ended={93} total={93} build="128" tag="v0.2.0" />,
};

export const ReleasedEmpty: StoryObj = {
  name: "已发布，构建号和标签没填",
  render: () => <Released />,
};

export const Fits: StoryObj = {
  name: "已发布，构建号和标签正好放得下",
  render: () => <Released build="v1.2.3-beta.10" tag="第一个能用的版本" />,
};

export const Long: StoryObj = {
  name: "已发布，构建号和标签很长",
  render: () => (
    <Released
      build="3d924257e47b0c1f5a86d9e2b7340c18f6ea5d92"
      tag="第一个能自己管理自己的版本，名字很长，这一列里放不下，末尾要省略"
    />
  ),
};

export const TypeMenu: StoryObj = {
  name: "类型的菜单，有 Story 时修复选不了",
  render: () => <Unreleased hasStory ended={93} total={94} />,
  play: async ({ canvas }) => {
    fireEvent.click(canvas.getByRole("button", { name: t("web.dialog.record.type") }));
    await screen.findByRole("menu");
  },
};

/** 摆状态和核对两行 */
function Checking({
  state = "open",
  assignment,
}: {
  state?: "open" | "verified";
  assignment: Assignment;
}) {
  return (
    <PropertyAside>
      <PropertyList>
        <StateProperty>
          <VersionStateBadge state={state} />
        </StateProperty>
        <CheckProperty assignment={assignment} verified={state === "verified"} />
      </PropertyList>
    </PropertyAside>
  );
}

export const CheckedBySubagent: StoryObj = {
  name: "核对，标着子 agent",
  render: () => <Checking assignment={{ assignee: "subagent", result: null }} />,
};

export const CheckFailed: StoryObj = {
  name: "核对，没通过",
  render: () => <Checking assignment={{ assignee: "user", result: "failed" }} />,
};

export const VerifiedCheck: StoryObj = {
  name: "核对，已确认，需要人工操作",
  render: () => <Checking state="verified" assignment={{ assignee: "user", result: null }} />,
};

/** 摆一列, 构建号的小框开着 */
function Editing({ build = "", ...result }: { build?: string } & Partial<DialogControl>) {
  const [open, setOpen] = useState(true);
  const control = {
    changed: false,
    refused: undefined,
    done: false,
    ...result,
    open,
    onOpenChange: setOpen,
  };
  return (
    <PropertyAside>
      <PropertyList>
        <BuildProperty build={build} edit={{ control, onSave: action("onSave") }} />
      </PropertyList>
    </PropertyAside>
  );
}

export const EditEmpty: StoryObj = {
  name: "构建号的小框，空的",
  render: () => <Editing />,
};

export const EditFilled: StoryObj = {
  name: "构建号的小框，填着的",
  render: () => <Editing build="128" />,
};

export const EditChanged: StoryObj = {
  name: "构建号的小框，已被别处改过",
  render: () => <Editing build="128" changed />,
};

export const EditRefused: StoryObj = {
  name: "构建号的小框，规则不让做",
  render: () => <Editing build="128" refused={t("version.isReleased", { number: "0.1.0" })} />,
};
