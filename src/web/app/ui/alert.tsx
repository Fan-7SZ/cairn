import { clsx } from "cn";
import { InfoIcon, OctagonXIcon, TriangleAlertIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Body } from "./text.tsx";

// 框里的提醒: Alert 里放一句或几句 AlertText

/** 描述提醒的三种语气: 普通、警告、错误 */
export type AlertVariant = "default" | "warning" | "destructive";

/** 取语气对应的图标和颜色 */
function alertStyle(variant: AlertVariant) {
  switch (variant) {
    case "default":
      return { Icon: InfoIcon, color: "border-transparent bg-muted" };
    case "warning":
      return {
        Icon: TriangleAlertIcon,
        color: "border-warning-border bg-warning-muted text-warning-text",
      };
    case "destructive":
      return {
        Icon: OctagonXIcon,
        color: "border-destructive-border bg-destructive-muted text-destructive-text",
      };
  }
}

/** 画提醒的框和图标 */
export function Alert({
  variant = "default",
  children,
}: {
  variant?: AlertVariant;
  children: ReactNode;
}) {
  const { Icon, color } = alertStyle(variant);
  return (
    <div
      role="alert"
      data-slot="alert"
      className={clsx("flex gap-2 rounded-lg border px-2.5 py-2", color)}
    >
      <span className="flex h-5 shrink-0 items-center">
        <Icon className="size-4" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">{children}</div>
    </div>
  );
}

/** 画提醒里的一句话 */
export function AlertText({ children }: { children: ReactNode }) {
  return <Body>{children}</Body>;
}
