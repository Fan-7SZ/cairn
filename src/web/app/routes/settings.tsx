import { homedir } from "node:os";
import { Fragment } from "react";
import { type ActionFunctionArgs, type LoaderFunctionArgs, useLoaderData } from "react-router";
import { loadSettings } from "#core/services/config.ts";
import { listTemplateGates } from "#core/services/gate-template.ts";
import { projectInfo } from "#core/services/project.ts";
import { loadAppearance, loadEditor } from "#core/services/web.ts";
import { t } from "#core/utils/i18n.ts";
import {
  SavedAppearance,
  SavedCheckpointTemplate,
  SavedEditor,
  SavedLanguages,
  SavedPermissions,
  SavedSkills,
} from "../components/saved-settings.tsx";
import { withProjectRoot } from "../load.server.ts";
import { applySettingsRequest } from "../settings.server.ts";
import type { SettingsRequest } from "../settings-request.ts";
import { submitResult } from "../submit.server.ts";
import { Page } from "../ui/page.tsx";
import { PageHeader, PageHeaderTitle } from "../ui/page-header.tsx";

export function loader(args: LoaderFunctionArgs) {
  return withProjectRoot(args, (root) => {
    const home = homedir();
    const { id } = projectInfo({ root });
    return {
      id,
      ...loadSettings(home, id),
      appearance: loadAppearance(home),
      editor: loadEditor(home),
      checkpoints: listTemplateGates({ root }),
    };
  });
}

/** 设置页上改的每一项都提交到这里 */
export function action(args: ActionFunctionArgs) {
  return withProjectRoot(args, async (root) => {
    const request: SettingsRequest = await args.request.json();
    return submitResult(() =>
      applySettingsRequest({ root, home: homedir(), id: projectInfo({ root }).id }, request),
    );
  });
}

export default function SettingsPage() {
  const { id, languages, levels, appearance, editor, checkpoints, platform } =
    useLoaderData<typeof loader>();
  return (
    // 换一个项目时全部重来, 展开的不带过去
    <Fragment key={id}>
      <Page>
        <title>{t("web.page.settings")}</title>
        <PageHeader>
          <PageHeaderTitle>{t("web.page.settings")}</PageHeaderTitle>
        </PageHeader>
        <SavedLanguages languages={languages} />
        <SavedAppearance appearance={appearance} />
        <SavedEditor editor={editor} />
        <SavedCheckpointTemplate names={checkpoints} />
        <SavedPermissions levels={levels} />
        <SavedSkills platform={platform} />
      </Page>
    </Fragment>
  );
}
