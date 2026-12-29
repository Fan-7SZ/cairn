import type { Meta, StoryObj } from "@storybook/react-vite";
import { type ReactNode, useState } from "react";
import { action } from "storybook/actions";
import { fireEvent, screen } from "storybook/test";
import type { Assignment } from "#core/domain/assignee.ts";
import type { CardState } from "#core/domain/card.ts";
import { type PickVersion, versionAccepts } from "#core/domain/version.ts";
import type { Seen } from "#core/services/unchanged.ts";
import { t } from "#core/utils/i18n.ts";
import type { DialogControl } from "../submit.ts";
import { Button } from "../ui/button.tsx";
import {
  MergeVersionDialog,
  ReleaseVersionDialog,
  RemoveVersionDialog,
  UnverifyVersionDialog,
  type VerifiedSeen,
  VerifyVersionDialog,
} from "./version-step-dialogs.tsx";

export default { title: "弹框/推进版本之前" } satisfies Meta;

const agent: Assignment = { assignee: "agent", result: null };
const subagent: Assignment = { assignee: "subagent", result: null };
const failed: Assignment = { assignee: "user", result: "failed" };

/** 造一个版本的样子 */
function seenWith(assignment: Assignment, goal: string): Seen {
  return {
    state: "open",
    flags: [],
    assignment: { ...assignment, worktree: null },
    historyId: null,
    goal,
    criteria: [],
    cards: [{ id: "C118", state: "done" }],
  };
}

const before = seenWith(subagent, "进一步完善 cli 界面和交互逻辑");

/** 摆一个开着的弹框和再打开它的按钮, now 是上次提交时已经变成的样子, refused 是规则不让做的原因 */
function Opened({
  now,
  refused,
  children,
}: {
  now?: Seen;
  refused?: string;
  children: (control: DialogControl<Seen>) => ReactNode;
}) {
  const [open, setOpen] = useState(true);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        open
      </Button>
      {children({
        open,
        onOpenChange: setOpen,
        changed: now !== undefined,
        now,
        refused,
        done: false,
      })}
    </>
  );
}

/** 画确认达成的弹框 */
function Verify({ assignment, now }: { assignment: Assignment; now?: Seen }) {
  return (
    <Opened now={now}>
      {(control) => (
        <VerifyVersionDialog
          control={control}
          id="V2"
          assignment={assignment}
          before={before}
          onConfirm={action("onConfirm")}
        />
      )}
    </Opened>
  );
}

export const VerifyWorking: StoryObj = {
  name: "弹框/确认达成，标着子 agent",
  render: () => <Verify assignment={subagent} />,
};

export const VerifyFailed: StoryObj = {
  name: "弹框/确认达成，核对没通过",
  render: () => <Verify assignment={failed} />,
};

export const VerifyStateChanged: StoryObj = {
  name: "弹框/确认达成，状态已更新",
  render: () => <Verify assignment={agent} now={seenWith(agent, before.goal ?? "")} />,
};

export const VerifyContentChanged: StoryObj = {
  name: "弹框/确认达成，内容已更新",
  render: () => <Verify assignment={subagent} now={seenWith(subagent, "新目标")} />,
};

export const UnverifyWorking: StoryObj = {
  name: "弹框/撤掉确认，标着子 agent",
  render: () => (
    <Opened>
      {(control) => (
        <UnverifyVersionDialog
          control={control}
          id="V2"
          assignment={subagent}
          before={before}
          onConfirm={action("onConfirm")}
        />
      )}
    </Opened>
  ),
};

/** 造几张同一个状态的卡片 */
function cardsWith(state: CardState, count: number) {
  return Array.from({ length: count }, (_, index) => ({ id: `C${index}`, state }));
}

const verified: VerifiedSeen = {
  state: "verified",
  flags: [],
  assignment: null,
  historyId: 1,
  goal: before.goal ?? "",
  criteria: [],
  cards: [...cardsWith("done", 92), ...cardsWith("dropped", 1)],
  number: "0.2.0",
  uncheckedGates: [],
  build: null,
  tag: null,
};

/** 画发布的弹框, seen 是和都没填、都勾了的版本不一样的几样 */
function Release({
  seen,
  previous = "0.1.0",
  changed = false,
}: {
  seen?: Partial<VerifiedSeen>;
  previous?: string | null;
  changed?: boolean;
}) {
  const shown = { ...verified, ...seen };
  return (
    <Opened now={changed ? shown : undefined}>
      {(control) => (
        <ReleaseVersionDialog
          control={control}
          id="V2"
          type="y"
          previous={previous}
          seen={shown}
          before={verified}
          onConfirm={action("onConfirm")}
        />
      )}
    </Opened>
  );
}

export const ReleaseVersion: StoryObj = {
  name: "弹框/发布",
  render: () => <Release />,
};

/** 画第一次发布, 起始版本号填着 0.1.0 */
const renderFirst = () => <Release previous={null} seen={{ number: "0.1.0" }} />;

/** 改起始版本号 */
async function fillStart(value: string) {
  const input = await screen.findByRole("textbox", { name: t("web.property.versionNumber") });
  fireEvent.change(input, { target: { value } });
}

export const StartNumber: StoryObj = {
  name: "弹框/起始版本号",
  render: renderFirst,
};

export const StartNumberInvalid: StoryObj = {
  name: "弹框/起始版本号，格式不对",
  render: renderFirst,
  play: () => fillStart("1.5"),
};

export const ReleaseFirst: StoryObj = {
  name: "弹框/发布，填完起始版本号",
  render: renderFirst,
  play: async () => {
    await fillStart("1.2.0");
    fireEvent.click(screen.getByRole("button", { name: t("web.dialog.startNumber.submit") }));
  },
};

export const ReleaseFilled: StoryObj = {
  name: "弹框/发布，写了版本说明",
  render: () => <Release />,
  play: async () => {
    const notes = await screen.findByRole("textbox", { name: t("web.section.releaseNotes") });
    fireEvent.change(notes, { target: { value: "可以在网页上管理卡片了\n\n已知问题：…" } });
  },
};

export const ReleaseUnchecked: StoryObj = {
  name: "弹框/发布，有没完成的检查点",
  render: () => <Release seen={{ uncheckedGates: ["检查点内容"] }} />,
};

export const ReleaseWorking: StoryObj = {
  name: "弹框/发布，标着子 agent",
  render: () => <Release seen={{ assignment: { ...subagent, worktree: null } }} />,
};

export const ReleaseContentChanged: StoryObj = {
  name: "弹框/发布，内容已更新",
  render: () => (
    <Release changed previous="0.2.0" seen={{ number: "0.3.0", build: "128", tag: "v0.3.0" }} />
  ),
};

const targets: PickVersion[] = [
  { id: "V4", type: "z", verified: false, checking: false, checked: false, goal: "修几个小问题" },
  { id: "V3", type: "y", verified: false, checking: false, checked: true, goal: "web UI" },
  {
    id: "V2",
    type: "y",
    verified: false,
    checking: false,
    checked: false,
    goal: before.goal ?? "",
  },
];

/** 画合并的弹框, 要并走的版本里有 Story */
function Merge({
  versions = targets.slice(1),
  assignment = null,
  refused,
  onConfirm = action("onConfirm"),
}: {
  versions?: PickVersion[];
  assignment?: Assignment | null;
  refused?: string;
  onConfirm?: () => void;
}) {
  return (
    <Opened refused={refused}>
      {(control) => (
        <MergeVersionDialog
          control={control}
          id="V5"
          assignment={assignment}
          before={before}
          options={versions.map((version) => ({ version, ...versionAccepts(version, true) }))}
          onConfirm={onConfirm}
        />
      )}
    </Opened>
  );
}

/** 画点了合并以后被拒的弹框, V2 在选好以后才确认 */
function RefusedMerge() {
  const [refused, setRefused] = useState<string>();
  return (
    <Merge
      versions={targets.map((each) => ({
        ...each,
        verified: each.id === "V2" && refused !== undefined,
      }))}
      refused={refused}
      onConfirm={() => setRefused("版本 V2 已确认")}
    />
  );
}

/** 选中一个版本 */
async function pick(id: RegExp) {
  fireEvent.click(await screen.findByRole("radio", { name: id }));
}

const pickV2 = () => pick(/V2/);

export const MergeNotPicked: StoryObj = {
  name: "弹框/合并，没选",
  render: () => <Merge />,
};

export const MergePicked: StoryObj = {
  name: "弹框/合并，选了 V2",
  render: () => <Merge />,
  play: pickV2,
};

export const MergeChecked: StoryObj = {
  name: "弹框/合并，选中的有核对结果",
  render: () => <Merge />,
  play: () => pick(/V3/),
};

export const MergeBlocked: StoryObj = {
  name: "弹框/合并，有放不进的",
  render: () => (
    <Merge
      versions={[
        {
          id: "V7",
          type: "y",
          verified: false,
          checking: true,
          checked: false,
          goal: "换掉旧的导出",
        },
        {
          id: "V6",
          type: "x",
          verified: true,
          checking: false,
          checked: false,
          goal: "第一个稳定版",
        },
        ...targets,
      ]}
    />
  ),
};

export const MergeWorking: StoryObj = {
  name: "弹框/合并，标着子 agent",
  render: () => <Merge versions={targets} assignment={subagent} />,
  play: pickV2,
};

export const MergeRefused: StoryObj = {
  name: "弹框/合并，规则不让做",
  render: () => <RefusedMerge />,
  play: async () => {
    await pickV2();
    fireEvent.click(screen.getByRole("button", { name: t("web.dialog.merge.submit") }));
  },
};

export const RemoveVersion: StoryObj = {
  name: "弹框/删除版本",
  render: () => (
    <Opened>
      {(control) => (
        <RemoveVersionDialog
          control={control}
          id="V5"
          before={before}
          onConfirm={action("onConfirm")}
        />
      )}
    </Opened>
  ),
};
