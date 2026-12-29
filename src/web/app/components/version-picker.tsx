import type { ReactNode } from "react";
import {
  type PickBlockReason,
  type PickVersion,
  type VersionAccepts,
  versionTypeName,
} from "#core/domain/version.ts";
import { t } from "#core/utils/i18n.ts";
import { Badge } from "../ui/badge.tsx";
import { RadioCard, RadioCards, RadioCardText } from "../ui/radio-group.tsx";
import { Body } from "../ui/text.tsx";

// 弹框里选一个版本的列表

/** 描述列表里的一个版本, 放不进的带原因 */
export type VersionOption = { version: PickVersion } & VersionAccepts;

/** 返回选中的版本, 现在放不进了、没选是 undefined */
export function acceptedVersion(
  options: VersionOption[],
  picked: string | null,
): PickVersion | undefined {
  return options.find(({ version, allowed }) => version.id === picked && allowed)?.version;
}

/** 返回版本放不进的原因 */
function blockedText(reason: PickBlockReason): string {
  switch (reason) {
    case "storyNotInPatch":
      return t("web.dialog.pick.storyNotInPatch");
    case "verified":
      return t("web.dialog.pick.verified");
    case "checking":
      return t("web.dialog.pick.checking");
  }
}

/** 画能选的版本: 编号、类型、目标; picked 是选中的编号, children 是排在后面的别的选项 */
export function VersionPicker({
  options,
  picked,
  onPick,
  children,
}: {
  options: VersionOption[];
  picked: string | null;
  onPick: (picked: string | null) => void;
  children?: ReactNode;
}) {
  return (
    <RadioCards aria-label={t("web.tree.versions")} value={picked} onValueChange={onPick}>
      {options.map(({ version: { id, type, goal }, ...accepts }) => (
        <RadioCard
          key={id}
          value={id}
          reason={accepts.allowed ? undefined : blockedText(accepts.reason)}
        >
          <Body as="span" strong>
            {id}
          </Body>
          <Badge variant="outline">{versionTypeName(type)}</Badge>
          <RadioCardText>{goal}</RadioCardText>
        </RadioCard>
      ))}
      {children}
    </RadioCards>
  );
}
