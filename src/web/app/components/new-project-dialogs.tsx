import { type RefObject, useRef, useState } from "react";
import { LANGUAGES, languageName } from "#core/domain/language.ts";
import {
  guideFileOf,
  PLATFORM_CHOICES,
  type PlatformChoice,
  platformName,
  skillsDirOf,
} from "#core/domain/platform.ts";
import type { InitAnswers, Placed } from "#core/services/init.ts";
import type { CreatedProject } from "#core/services/web.ts";
import { currentLanguage, t } from "#core/utils/i18n.ts";
import type { useNewProject } from "../new-project.ts";
import type { ChosenWorktree, NewFolder } from "../open-folder.ts";
import type { DialogControl } from "../submit.ts";
import { Alert, AlertText } from "../ui/alert.tsx";
import { Button } from "../ui/button.tsx";
import { DialogBody, DialogFooter, DialogTitle } from "../ui/dialog.tsx";
import { Field, FieldDescription, FieldLabel } from "../ui/field.tsx";
import { Input } from "../ui/input.tsx";
import { List, ListItem, ListItemNote, ListItemText } from "../ui/list.tsx";
import { RadioGroup, RadioGroupItem } from "../ui/radio-group.tsx";
import { Body, Code } from "../ui/text.tsx";
import { ActionDialog, ActionForm, dialogOf } from "./action-dialog.tsx";
import { FolderPathDialog } from "./folder-dialogs.tsx";

// 新建项目的弹框: 填四项, 建好的清单, 请到主工作区新建

type CreateProps = {
  control: DialogControl;
  folder: NewFolder;
  onConfirm: (answers: InitAnswers) => void;
};

/** 画平台这个字段, 下面写会写进哪里 */
function PlatformField({
  value,
  onChange,
}: {
  value: PlatformChoice;
  onChange: (value: PlatformChoice) => void;
}) {
  return (
    <Field>
      <FieldLabel>{t("web.dialog.newProject.platform")}</FieldLabel>
      <RadioGroup orientation="horizontal" value={value} onValueChange={onChange}>
        {PLATFORM_CHOICES.map((each) => (
          <RadioGroupItem key={each} value={each}>
            {platformName(each)}
          </RadioGroupItem>
        ))}
      </RadioGroup>
      {value !== "none" && (
        <FieldDescription>
          {t("web.dialog.newProject.writes", {
            skills: `${skillsDirOf(value)}/`,
            guide: guideFileOf(value),
          })}
        </FieldDescription>
      )}
    </Field>
  );
}

function CreateForm({
  control,
  folder,
  descriptionRef,
  onConfirm,
}: CreateProps & { descriptionRef: RefObject<HTMLInputElement | null> }) {
  const [title, setTitle] = useState(folder.name);
  const [description, setDescription] = useState("");
  const [platform, setPlatform] = useState<PlatformChoice>("claude");
  const [language, setLanguage] = useState(currentLanguage);
  return (
    <ActionForm
      // 没建成的原因写在最下面, 不写在最上面
      control={{ ...control, refused: undefined }}
      title={t("web.dialog.newProject.title")}
      detail={folder.shownPath}
      confirm={t("web.dialog.newProject.submit")}
      ready={description.trim() !== ""}
      onConfirm={() => onConfirm({ title, description, platform, language })}
    >
      <Field>
        <FieldLabel>{t("web.dialog.newProject.name")}</FieldLabel>
        <Input value={title} onValueChange={setTitle} />
      </Field>
      <Field>
        <FieldLabel>{t("web.dialog.newProject.description")}</FieldLabel>
        <Input ref={descriptionRef} value={description} onValueChange={setDescription} />
      </Field>
      <PlatformField value={platform} onChange={setPlatform} />
      <Field>
        <FieldLabel>{t("web.dialog.newProject.language")}</FieldLabel>
        <RadioGroup orientation="horizontal" value={language} onValueChange={setLanguage}>
          {LANGUAGES.map((each) => (
            <RadioGroupItem key={each} value={each}>
              {languageName(each)}
            </RadioGroupItem>
          ))}
        </RadioGroup>
      </Field>
      {control.refused !== undefined && (
        <Alert variant="destructive">
          <AlertText>{t("web.dialog.newProject.failed", { reason: control.refused })}</AlertText>
        </Alert>
      )}
    </ActionForm>
  );
}

/** 写一项是新建、追加还是跳过 */
function placedText(placed: Placed): string {
  switch (placed) {
    case "create":
      return t("web.dialog.newProject.placed.create");
    case "append":
      return t("web.dialog.newProject.placed.append");
    case "skip":
      return t("web.dialog.newProject.placed.skip");
  }
}

/** 画建好以后的清单 */
function CreatedList({
  folder,
  created: { title, placed },
  onEnter,
}: {
  folder: NewFolder;
  created: CreatedProject;
  onEnter: () => void;
}) {
  return (
    <>
      <DialogTitle detail={folder.shownPath}>
        {t("web.dialog.newProject.created", { title })}
      </DialogTitle>
      <DialogBody>
        <List>
          {placed.map((item) => (
            <ListItem key={item.path} dense>
              <ListItemText>
                <Code>{item.path}</Code>
              </ListItemText>
              <ListItemNote>{placedText(item.placed)}</ListItemNote>
            </ListItem>
          ))}
        </List>
      </DialogBody>
      <DialogFooter>
        <Button autoFocus onClick={onEnter}>
          {t("web.dialog.newProject.enter")}
        </Button>
      </DialogFooter>
    </>
  );
}

/** 画新建项目的弹框, 给了 created 时换成清单 */
export function NewProjectDialog({
  created,
  onEnter,
  ...form
}: CreateProps & { created: CreatedProject | undefined; onEnter: () => void }) {
  const description = useRef<HTMLInputElement>(null);
  return (
    <ActionDialog control={form.control} size="medium" initialFocus={description}>
      {created ? (
        <CreatedList folder={form.folder} created={created} onEnter={onEnter} />
      ) : (
        <CreateForm {...form} descriptionRef={description} />
      )}
    </ActionDialog>
  );
}

type MainWorktreeProps = {
  control: DialogControl;
  worktree: ChosenWorktree;
  onConfirm: () => void;
};

function MainWorktreeForm({ control, worktree, onConfirm }: MainWorktreeProps) {
  return (
    <ActionForm
      control={control}
      title={t("web.dialog.mainWorktree.title")}
      confirm={t("web.dialog.mainWorktree.submit")}
      onConfirm={onConfirm}
    >
      <Body>
        {t("web.dialog.mainWorktree.text", {
          path: worktree.shownPath,
          main: worktree.main.shownPath,
        })}
      </Body>
    </ActionForm>
  );
}

/** 画选了附属 worktree 时, 请到主工作区新建的弹框 */
export const MainWorktreeDialog = dialogOf(MainWorktreeForm, { hasFields: false, size: "medium" });

/** 画新建项目用到的全部弹框, 选过文件夹才有后两个 */
export function NewProjectDialogs({
  path,
  create: { folder, ...create },
  mainWorktree: { worktree, ...mainWorktree },
}: ReturnType<typeof useNewProject>["dialogs"]) {
  return (
    <>
      <FolderPathDialog
        {...path}
        title={t("web.dialog.newProject.title")}
        confirm={t("web.dialog.newProject.next")}
      />
      {folder && <NewProjectDialog {...create} folder={folder} />}
      {worktree && <MainWorktreeDialog {...mainWorktree} worktree={worktree} />}
    </>
  );
}
