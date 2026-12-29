import { useState } from "react";
import { useParams } from "react-router";
import type { FocusVersion } from "#core/services/focus.ts";
import { t } from "#core/utils/i18n.ts";
import { showNotDone } from "./components/toasts.tsx";
import { useSubmit } from "./submit.ts";

// 聚焦的版本: 项目卡片上怎么写, 勾选和取消怎么提交

/** 描述一次勾选或取消 */
export type FocusRequest = { version: string; focused: boolean };

/** 写聚焦了哪些版本, versions 从新到旧 */
export function focusText(versions: FocusVersion[]): string {
  if (versions.length === 0) return t("web.sidebar.noOpenVersions");
  const focused = versions.filter((version) => version.focused).toReversed();
  if (focused.length === versions.length) return t("web.sidebar.allOpenVersions");
  const [first] = focused;
  if (focused.length === 1 && first?.goal) return `${first.id} · ${first.goal}`;
  return focused.map(({ id }) => id).join(t("web.sidebar.versionSeparator"));
}

/** 管一个版本的勾选: 先换成点的样子, 出了结果换回最新的 */
export function useFocus({ id, focused }: FocusVersion) {
  const { project } = useParams();
  const [wanted, setWanted] = useState<boolean>();
  const submit = useSubmit<unknown, never>((result) => {
    setWanted(undefined);
    if (result.kind === "refused") showNotDone(result.reason);
  }, `/${project}/focus`);
  const onChange = async (next: boolean) => {
    // 上一次还没出结果
    if (wanted !== undefined) return;
    setWanted(next);
    const request: FocusRequest = { version: id, focused: next };
    if (!(await submit(request))) setWanted(undefined);
  };
  return { checked: wanted ?? focused, onChange };
}
