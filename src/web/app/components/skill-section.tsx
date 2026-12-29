import { languageName } from "#core/domain/language.ts";
import {
  guideFileOf,
  PLATFORM_CHOICES,
  type PlatformChoice,
  platformName,
  skillsDirOf,
} from "#core/domain/platform.ts";
import type { Action, PlatformDiff, SyncPlan } from "#core/services/skills.ts";
import { t } from "#core/utils/i18n.ts";
import type { DialogControl } from "../submit.ts";
import { Button } from "../ui/button.tsx";
import { DialogDescription, DialogGroup, DialogScroll } from "../ui/dialog.tsx";
import {
  List,
  ListItem,
  ListItemEnd,
  ListItemStatus,
  ListItemText,
  ListItemTextStatus,
} from "../ui/list.tsx";
import { Section, SectionHeader, SectionTitle } from "../ui/section.tsx";
import { Body, Code } from "../ui/text.tsx";
import { ActionForm, contentChangedText, dialogOf } from "./action-dialog.tsx";
import { ChoiceItem } from "./settings-sections.tsx";

// 设置页里平台和更新 skill 这一节, 和更新之前列出文件的弹框

/** 画平台和更新 skill 两行, 还没选过平台时不能更新 */
export function SkillSection({
  platform,
  onPlatformChange,
  onUpdate,
}: {
  platform: PlatformChoice | null;
  onPlatformChange: (platform: PlatformChoice) => void;
  onUpdate: () => void;
}) {
  return (
    <Section>
      <SectionHeader>
        <SectionTitle>{t("web.settings.skills")}</SectionTitle>
      </SectionHeader>
      <List>
        <ChoiceItem
          name={t("web.settings.platform")}
          hint={t("web.settings.platformHint")}
          choices={PLATFORM_CHOICES.map((each) => ({ value: each, label: platformName(each) }))}
          value={platform}
          onChange={onPlatformChange}
        />
        <ListItem>
          <ListItemText>
            <Body as="span" strong>
              {t("web.settings.updateSkills")}
            </Body>
          </ListItemText>
          {platform === null ? (
            <ListItemStatus>{t("web.settings.choosePlatformFirst")}</ListItemStatus>
          ) : (
            <ListItemEnd>
              <Button variant="outline" size="sm" onClick={onUpdate}>
                {t("web.settings.update")}
              </Button>
            </ListItemEnd>
          )}
        </ListItem>
      </List>
    </Section>
  );
}

/** 返回一项要做的事的显示名 */
function actionName(action: Action): string {
  switch (action) {
    case "add":
      return t("web.dialog.updateSkills.add");
    case "update":
      return t("web.dialog.updateSkills.update");
    case "delete":
      return t("web.dialog.updateSkills.delete");
  }
}

function PlannedItem({ name, action }: { name: string; action: Action }) {
  return (
    <ListItem dense>
      <ListItemTextStatus status={actionName(action)} destructive={action === "delete"}>
        <Code>{name}</Code>
      </ListItemTextStatus>
    </ListItem>
  );
}

/** 画一个平台要动的 skill 文件和说明文件, 没有的那一组不画 */
function PlatformFiles({ diff: { platform, skills, guide } }: { diff: PlatformDiff }) {
  return (
    <>
      {skills.length > 0 && (
        <DialogGroup label={<Code tone="muted">{`${skillsDirOf(platform)}/`}</Code>}>
          <List>
            {skills.flatMap(({ name, files }) =>
              files.map(({ path, action }) => (
                <PlannedItem key={`${name}/${path}`} name={`${name}/${path}`} action={action} />
              )),
            )}
          </List>
        </DialogGroup>
      )}
      {guide !== null && (
        <DialogGroup label={<Code tone="muted">{guideFileOf(platform)}</Code>}>
          <List>
            <PlannedItem name={t("web.dialog.updateSkills.guide")} action={guide} />
          </List>
        </DialogGroup>
      )}
    </>
  );
}

/** 描述改了哪一项设置以后弹出来的 */
type ChangedSetting = "language" | "platform";

/** 返回弹框的标题, 不是改了设置弹出来的写更新 */
function updateTitle({ language, platform }: SyncPlan, changedSetting: ChangedSetting | undefined) {
  if (changedSetting === "language") {
    return t("web.dialog.updateSkills.languageChanged", { language: languageName(language) });
  }
  if (changedSetting === "platform" && platform !== null) {
    return t("web.dialog.updateSkills.platformChanged", { platform: platformName(platform) });
  }
  return t("web.settings.updateSkills");
}

/** 列出方案里每一项要做的事 */
function actionsOf({ platforms }: SyncPlan): Action[] {
  return platforms.flatMap(({ skills, guide }) => [
    ...skills.flatMap(({ files }) => files.map(({ action }) => action)),
    ...(guide === null ? [] : [guide]),
  ]);
}

/** 写新增、更新、删除各几项, 没有的不写 */
function countText(actions: Action[]): string {
  const count = (action: Action) => actions.filter((each) => each === action).length;
  const [add, update, remove] = [count("add"), count("update"), count("delete")];
  return [
    add > 0 && t("web.dialog.updateSkills.addCount", { count: add }),
    update > 0 && t("web.dialog.updateSkills.updateCount", { count: update }),
    remove > 0 && t("web.dialog.updateSkills.deleteCount", { count: remove }),
  ]
    .filter((text) => text !== false)
    .join(t("web.dialog.updateSkills.countSeparator"));
}

function UpdateSkillsForm({
  control,
  plan,
  changedSetting,
  onConfirm,
}: {
  control: DialogControl;
  plan: SyncPlan;
  /** 直接点更新的不给 */
  changedSetting?: ChangedSetting;
  onConfirm: () => void;
}) {
  const actions = actionsOf(plan);
  const onlyDelete = actions.every((action) => action === "delete");
  return (
    <ActionForm
      control={control}
      title={updateTitle(plan, changedSetting)}
      warnings={[contentChangedText(control)]}
      confirm={
        onlyDelete ? t("web.dialog.updateSkills.delete") : t("web.dialog.updateSkills.submit")
      }
      destructive={onlyDelete}
      onConfirm={onConfirm}
    >
      {/* 只有删除时没有哪种语言的版本可更新 */}
      {changedSetting === "language" && !onlyDelete && (
        <DialogDescription>
          {t("web.dialog.updateSkills.languageHint", { language: languageName(plan.language) })}
        </DialogDescription>
      )}
      {changedSetting === "platform" && <DialogDescription>{countText(actions)}</DialogDescription>}
      <DialogScroll>
        {plan.platforms.map((diff) => (
          <PlatformFiles key={diff.platform} diff={diff} />
        ))}
      </DialogScroll>
    </ActionForm>
  );
}

/** 画更新 skill 之前的弹框, 列出要动的文件 */
export const UpdateSkillsDialog = dialogOf(UpdateSkillsForm, { hasFields: false, size: "medium" });
