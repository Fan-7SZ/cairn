import type { ReactNode } from "react";
import {
  COMMAND_GROUPS,
  type ConfigurableCommand,
  DEFAULTS,
  type Level,
  levelsOf,
  type Overrides,
} from "#core/domain/permissions.ts";
import { t } from "#core/utils/i18n.ts";
import type { DialogControl } from "../submit.ts";
import { Button } from "../ui/button.tsx";
import {
  List,
  ListGroup,
  ListItem,
  ListItemChange,
  ListItemSelect,
  ListItemText,
} from "../ui/list.tsx";
import {
  Section,
  SectionActions,
  SectionHeader,
  SectionNote,
  SectionTitle,
} from "../ui/section.tsx";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger } from "../ui/select.tsx";
import { Code } from "../ui/text.tsx";
import { ActionForm, contentChangedText, dialogOf } from "./action-dialog.tsx";

// 设置页里 agent 权限这一节, 和恢复默认的弹框

/** 返回一组命令的显示名 */
function groupName(name: (typeof COMMAND_GROUPS)[number]["name"]): string {
  switch (name) {
    case "project":
      return t("web.settings.group.project");
    case "box & pool":
      return t("web.settings.group.boxAndPool");
    case "card":
      return t("web.settings.group.card");
    case "epic":
      return t("web.settings.group.epic");
    case "task":
      return t("web.settings.group.task");
    case "version":
      return t("web.settings.group.version");
  }
}

/** 画选一条命令档位的下拉 */
export function LevelSelect({
  command,
  level,
  onChange,
}: {
  command: ConfigurableCommand;
  level: Level;
  onChange: (level: Level) => void;
}) {
  return (
    <Select<Level>
      value={level}
      onValueChange={(next) => {
        // 选了原来那个也会调
        if (next !== null && next !== level) onChange(next);
      }}
    >
      <SelectTrigger aria-label={command} />
      <SelectContent>
        <SelectGroup>
          {levelsOf(command).map((each) => (
            <SelectItem key={each} value={each}>
              {each}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

/** 画全部命令, 每条右边的下拉由 children 画; canReset 是有和默认不同的 */
export function PermissionSection({
  canReset,
  onReset,
  children,
}: {
  canReset: boolean;
  onReset: () => void;
  children: (command: ConfigurableCommand) => ReactNode;
}) {
  return (
    <Section>
      <SectionHeader>
        <SectionTitle>{t("web.settings.permissions")}</SectionTitle>
        <SectionNote>{t("web.settings.permissionsHint")}</SectionNote>
        <SectionActions>
          <Button variant="outline" size="sm" disabled={!canReset} onClick={onReset}>
            {t("web.settings.resetPermissions")}
          </Button>
        </SectionActions>
      </SectionHeader>
      <List>
        {COMMAND_GROUPS.map(({ name, commands }, index) => (
          <ListGroup
            key={name}
            name={groupName(name)}
            detail={commands.length}
            defaultOpen={index === 0}
          >
            {commands.map((command) => (
              <ListItem key={command} indented>
                <ListItemText>
                  <Code>{command}</Code>
                </ListItemText>
                <ListItemSelect>{children(command)}</ListItemSelect>
              </ListItem>
            ))}
          </ListGroup>
        ))}
      </List>
    </Section>
  );
}

function ResetPermissionsForm({
  control,
  overrides,
  onConfirm,
}: {
  control: DialogControl;
  /** 和默认不同的几条 */
  overrides: Overrides;
  onConfirm: () => void;
}) {
  return (
    <ActionForm
      control={control}
      title={t("web.dialog.resetPermissions.title")}
      warnings={[contentChangedText(control)]}
      confirm={t("web.dialog.resetPermissions.submit")}
      onConfirm={onConfirm}
    >
      <List>
        {(Object.entries(overrides) as [ConfigurableCommand, Level][]).map(([command, level]) => (
          <ListItem key={command} dense>
            <ListItemText>
              <Code>{command}</Code>
            </ListItemText>
            <ListItemChange from={level} to={DEFAULTS[command]} />
          </ListItem>
        ))}
      </List>
    </ActionForm>
  );
}

/** 画恢复默认权限的弹框, 列出会变的几条 */
export const ResetPermissionsDialog = dialogOf(ResetPermissionsForm, {
  hasFields: false,
  size: "medium",
});
