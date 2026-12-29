import { clsx } from "cn";
import type { ReactElement } from "react";
import { Link } from "react-router";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip.tsx";

// 徽章上的提示

// 圈画在徽章里面: 表格的格子会裁掉伸到外面的
const triggerClass =
  "relative z-1 inline-flex shrink-0 rounded-full outline-none after:absolute after:inset-0 after:rounded-full focus-visible:after:ring-2 focus-visible:after:ring-ring/50 focus-visible:after:ring-inset";

/** 给一个徽章加提示, 停上去、键盘移上去都出现; to 是整行能点时那一行的地址, 点徽章也进那一行 */
export function BadgeHint({
  hint,
  to,
  children,
}: {
  hint: string;
  to?: string;
  children: ReactElement;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        aria-description={hint}
        closeOnClick={to !== undefined}
        render={
          to === undefined ? (
            <button type="button" className={clsx(triggerClass, "cursor-default")}>
              {children}
            </button>
          ) : (
            <Link to={to} className={triggerClass}>
              {children}
            </Link>
          )
        }
      />
      <TooltipContent>{hint}</TooltipContent>
    </Tooltip>
  );
}
