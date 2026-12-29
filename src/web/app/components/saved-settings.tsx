import { useState } from "react";
import { languageName } from "#core/domain/language.ts";
import {
  type ConfigurableCommand,
  type Level,
  type Levels,
  type Overrides,
  overridesOf,
} from "#core/domain/permissions.ts";
import { type PlatformChoice, platformName } from "#core/domain/platform.ts";
import type { Languages } from "#core/services/config.ts";
import type { SyncPlan } from "#core/services/skills.ts";
import type { Appearance, Editor } from "#core/store/schemas/web.ts";
import { t } from "#core/utils/i18n.ts";
import type { FilledCheckpoint } from "../edit-request.ts";
import type { PlannedSkills, SettingsRequest } from "../settings-request.ts";
import { useDialogSubmit, useStepDialog, useStepSubmit, useValueSubmit } from "../submit.ts";
import { CheckpointTemplateSection } from "./checkpoint-section.tsx";
import { LevelSelect, PermissionSection, ResetPermissionsDialog } from "./permission-section.tsx";
import { useSectionEdit } from "./saved-content.tsx";
import { AppearanceSection, EditorSection, LanguageSection } from "./settings-sections.tsx";
import { SkillSection, UpdateSkillsDialog } from "./skill-section.tsx";
import { showDone } from "./toasts.tsx";

// 设置页的几节, 点了就存

/** 管更新 skill: start 算出要更新什么, 有就开弹框, 没有就调 onNothing */
function useSkillUpdate(onNothing: (plan: SyncPlan) => void) {
  const [plan, setPlan] = useState<SyncPlan>();
  const { dialog, submit } = useDialogSubmit<number, SyncPlan>({
    onDone: (count) =>
      showDone(count === 0 ? t("web.toast.upToDate") : t("web.toast.skillsUpdated", { count })),
  });
  const ask = useStepSubmit<PlannedSkills, unknown>({
    // 只算方案, 不比对
    notAllowed: () => undefined,
    onDone: ({ plan, count }) => {
      if (count === 0) return onNothing(plan);
      setPlan(plan);
      dialog.onOpenChange(true);
    },
  });
  const start = () => {
    const request: SettingsRequest = { what: "planSkills" };
    return ask(request);
  };
  // 别处改过以后换成现在的
  const shown = dialog.now ?? plan;
  const update = shown && {
    control: dialog,
    plan: shown,
    onConfirm: () => {
      const request: SettingsRequest = { what: "updateSkills", seen: shown };
      submit(request);
    },
  };
  return { start, update };
}

/** 画平台和更新 skill, 换了平台以后接着问要不要更新 skill */
export function SavedSkills({ platform }: { platform: PlatformChoice | null }) {
  const direct = useSkillUpdate(() => showDone(t("web.toast.upToDate")));
  const changed = useSkillUpdate(({ platform }) => {
    if (platform !== null) {
      showDone(t("web.toast.platformChanged", { platform: platformName(platform) }));
    }
  });
  const { value, onChange } = useValueSubmit<PlatformChoice, null>(
    platform,
    (next): SettingsRequest => ({ what: "platform", platform: next }),
    { onDone: changed.start },
  );
  return (
    <>
      <SkillSection platform={value} onPlatformChange={onChange} onUpdate={direct.start} />
      {direct.update && <UpdateSkillsDialog {...direct.update} />}
      {changed.update && <UpdateSkillsDialog {...changed.update} changedSetting="platform" />}
    </>
  );
}

/** 画语言, 改了项目语言以后接着问要不要更新 skill */
export function SavedLanguages({ languages }: { languages: Languages }) {
  const { start, update } = useSkillUpdate(({ language }) =>
    showDone(t("web.toast.projectLanguageChanged", { language: languageName(language) })),
  );
  const project = useValueSubmit(
    languages.project,
    (language): SettingsRequest => ({ what: "projectLanguage", language }),
    { onDone: start },
  );
  const output = useValueSubmit(
    languages.output,
    (language): SettingsRequest => ({ what: "outputLanguage", language }),
  );
  return (
    <>
      <LanguageSection
        languages={{ project: project.value, output: output.value }}
        onChange={(setting, language) => {
          switch (setting) {
            case "project":
              return project.onChange(language);
            case "output":
              return output.onChange(language);
          }
        }}
      />
      {update && <UpdateSkillsDialog {...update} changedSetting="language" />}
    </>
  );
}

/** 画外观 */
export function SavedAppearance({ appearance }: { appearance: Appearance }) {
  const { value, onChange } = useValueSubmit(
    appearance,
    (next): SettingsRequest => ({ what: "appearance", appearance: next }),
  );
  return <AppearanceSection appearance={value} onChange={onChange} />;
}

/** 画编辑器 */
export function SavedEditor({ editor }: { editor: Editor }) {
  const { value, onChange } = useValueSubmit(
    editor,
    (next): SettingsRequest => ({ what: "editor", editor: next }),
  );
  return <EditorSection editor={value} onChange={onChange} />;
}

/** 画检查点模板 */
export function SavedCheckpointTemplate({ names }: { names: string[] }) {
  const { items, edit } = useSectionEdit<string, string, FilledCheckpoint>({
    owner: { kind: "project" },
    subject: "content",
    shown: names,
    seen: names,
    can: "all",
    requestOf: (edit) => ({ what: "checkpointTemplate", edit }),
  });
  return <CheckpointTemplateSection names={items} edit={edit} />;
}

/** 画一条命令的档位, 各自提交, 连着改几条不会丢 */
function SavedLevel({ command, level }: { command: ConfigurableCommand; level: Level }) {
  const { value, onChange } = useValueSubmit(
    level,
    (next): SettingsRequest => ({ what: "level", command, level: next }),
    { onDone: (next) => showDone(t("web.toast.permissionChanged", { command, level: next })) },
  );
  return <LevelSelect command={command} level={value} onChange={onChange} />;
}

/** 画 agent 权限 */
export function SavedPermissions({ levels }: { levels: Levels }) {
  const overrides = overridesOf(levels);
  const { shown, control, open, submit } = useStepDialog<Overrides, unknown, Overrides>(overrides, {
    // 别处已经都改回默认了, 没有要恢复的
    notAllowed: (now) => (Object.keys(now).length === 0 ? t("web.toast.changed") : undefined),
  });
  return (
    <>
      <PermissionSection canReset={Object.keys(overrides).length > 0} onReset={open}>
        {(command) => <SavedLevel command={command} level={levels[command]} />}
      </PermissionSection>
      <ResetPermissionsDialog
        control={control}
        overrides={shown}
        onConfirm={() => {
          const request: SettingsRequest = { what: "resetLevels", seen: shown };
          submit(request);
        }}
      />
    </>
  );
}
