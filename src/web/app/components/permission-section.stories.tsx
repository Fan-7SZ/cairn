import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { fireEvent, within } from "storybook/test";
import { DEFAULTS, type Overrides, overridesOf } from "#core/domain/permissions.ts";
import { t } from "#core/utils/i18n.ts";
import { LevelSelect, PermissionSection, ResetPermissionsDialog } from "./permission-section.tsx";

export default { title: "页面/设置的 agent 权限" } satisfies Meta;

const twoChanged: Overrides = { "box add": "ask", "card pick": "ask" };

/** 摆全部命令, 改了能恢复默认 */
function Permissions({
  overrides = {},
  open: defaultOpen = false,
  changed = false,
}: {
  overrides?: Overrides;
  open?: boolean;
  changed?: boolean;
}) {
  const [levels, setLevels] = useState({ ...DEFAULTS, ...overrides });
  const [open, setOpen] = useState(defaultOpen);
  const current = overridesOf(levels);
  return (
    <>
      <PermissionSection canReset={Object.keys(current).length > 0} onReset={() => setOpen(true)}>
        {(command) => (
          <LevelSelect
            command={command}
            level={levels[command]}
            onChange={(level) => setLevels({ ...levels, [command]: level })}
          />
        )}
      </PermissionSection>
      <ResetPermissionsDialog
        control={{ open, onOpenChange: setOpen, changed, refused: undefined, done: false }}
        overrides={current}
        onConfirm={() => {
          setOpen(false);
          setLevels(DEFAULTS);
        }}
      />
    </>
  );
}

export const Default: StoryObj = {
  name: "没改过，恢复默认点不了",
  render: () => <Permissions />,
};

export const Changed: StoryObj = {
  name: "改过两条",
  render: () => <Permissions overrides={twoChanged} />,
};

export const AskOrDeny: StoryObj = {
  name: "只能选 ask、deny 的",
  render: () => <Permissions />,
  play: async ({ canvasElement }) => {
    // 第一组最后一条是 project edit
    const select = await within(canvasElement).findByRole("combobox", { name: "project edit" });
    await fireEvent.click(select);
  },
};

export const Reset: StoryObj = {
  name: "弹框/恢复默认权限",
  render: () => <Permissions overrides={twoChanged} open />,
};

export const ResetChanged: StoryObj = {
  name: "弹框/恢复默认权限，别处改过",
  render: () => <Permissions overrides={twoChanged} open changed />,
};

export const Versions: StoryObj = {
  name: "展开版本",
  render: () => <Permissions />,
  play: async ({ canvasElement }) => {
    const row = await within(canvasElement).findByRole("button", {
      name: t("web.settings.group.version"),
    });
    await fireEvent.click(row);
  },
};
