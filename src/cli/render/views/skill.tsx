import { Text } from "ink";
import { guideFileOf, skillsDirOf } from "../../../domain/platform.ts";
import type { Action, PlatformDiff } from "../../../services/skills.ts";
import { t } from "../../../utils/i18n.ts";
import { Page, renderPage } from "./shared/page.tsx";
import { Tree, TreeItem, TreeItemLabel, TreeSub } from "./shared/tree.tsx";

// skill sync 的 Ink 视图

/** 返回一项要做的事的显示名 */
function actionName(action: Action): string {
  switch (action) {
    case "add":
      return t("skill.action.add");
    case "update":
      return t("skill.action.update");
    case "delete":
      return t("skill.action.delete");
  }
}

/** 把 skill sync 要动的东西画成树 */
export function renderSyncTree(
  root: string,
  platforms: PlatformDiff[],
  columns: number | undefined,
): string {
  return renderPage(
    <Page gap={0}>
      <Text>{root}</Text>
      <Tree>
        {platforms.flatMap((diff) => [
          diff.skills.length > 0 && (
            <TreeItem key={`${diff.platform}-skills`}>
              <TreeItemLabel>{`${skillsDirOf(diff.platform)}/`}</TreeItemLabel>
              <TreeSub>
                {diff.skills.map((s) => (
                  <TreeItem key={s.name}>
                    <TreeItemLabel>{s.name}</TreeItemLabel>
                    <TreeSub>
                      {s.files.map((f) => (
                        <TreeItem key={f.path}>
                          <TreeItemLabel>{`${f.path} (${actionName(f.action)})`}</TreeItemLabel>
                        </TreeItem>
                      ))}
                    </TreeSub>
                  </TreeItem>
                ))}
              </TreeSub>
            </TreeItem>
          ),
          diff.guide !== null && (
            <TreeItem key={`${diff.platform}-guide`}>
              <TreeItemLabel>{guideFileOf(diff.platform)}</TreeItemLabel>
              <TreeSub>
                <TreeItem>
                  <TreeItemLabel>{`## cairn (${actionName(diff.guide)})`}</TreeItemLabel>
                </TreeItem>
              </TreeSub>
            </TreeItem>
          ),
        ])}
      </Tree>
    </Page>,
    columns,
  );
}
