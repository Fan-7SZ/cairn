import type { ReactNode } from "react";
import type { Assignment } from "#core/domain/assignee.ts";
import { type CardType, cardTypeName } from "#core/domain/card.ts";
import { currentLanguage, t } from "#core/utils/i18n.ts";
import { useOwnerUrl } from "../edit.ts";
import { TextLink } from "../ui/link.tsx";
import { PropertyEmpty, PropertyItem, PropertyText } from "../ui/property-list.tsx";
import { HintedAssignmentBadge, MarkBadge } from "./state-badge.tsx";

// 右侧的状态、核对、类型、版本

/** 画状态, children 是状态的徽章 */
export function StateProperty({ children }: { children: ReactNode }) {
  return <PropertyItem name={t("web.property.state")}>{children}</PropertyItem>;
}

/** 画卡片、Task、版本谁在核和核对的结果, 没标过写「未核对」; verified 是版本已经确认 */
export function CheckProperty({
  assignment,
  verified,
}: {
  assignment: Assignment | null;
  verified?: boolean;
}) {
  return (
    <PropertyItem name={t("web.property.check")}>
      {assignment === null ? (
        <MarkBadge mark="unchecked" />
      ) : (
        <HintedAssignmentBadge assignment={assignment} verified={verified} />
      )}
    </PropertyItem>
  );
}

/** 画卡片的类型 */
export function TypeProperty({ type }: { type: CardType | null }) {
  return (
    <PropertyItem name={t("web.property.type")}>
      {type === null ? (
        <PropertyEmpty>{t("web.property.none")}</PropertyEmpty>
      ) : (
        <PropertyText>{cardTypeName(type, currentLanguage())}</PropertyText>
      )}
    </PropertyItem>
  );
}

/** 描述卡片归在哪: 一个版本, 产品层, 或者都没有; label 是版本显示成什么 */
export type CardVersion = { id: string; label: string } | "product" | null;

function VersionLink({ id, label }: { id: string; label: string }) {
  return <TextLink to={useOwnerUrl({ kind: "version", id })}>{label}</TextLink>;
}

/** 画卡片归在哪个版本, 点了打开它 */
export function VersionProperty({ version }: { version: CardVersion }) {
  return (
    <PropertyItem name={t("web.property.version")}>
      {version === null && <PropertyEmpty>{t("web.property.none")}</PropertyEmpty>}
      {version === "product" && <PropertyText>{t("web.property.productLayer")}</PropertyText>}
      {version !== null && version !== "product" && <VersionLink {...version} />}
    </PropertyItem>
  );
}
