import { LockIcon } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip.tsx";

// 标题旁边的锁

/** 画一把锁, 停上去、键盘移上去都出现原因 */
export function LockHint({ reason }: { reason: string }) {
  return (
    <Tooltip>
      <TooltipTrigger
        aria-label={reason}
        closeOnClick={false}
        render={
          <button
            type="button"
            // 图标小, 四周多留一圈能停上去的地方
            className="-m-1 inline-flex shrink-0 cursor-default rounded-sm p-1 text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            <LockIcon className="size-3.5 stroke-[2.29px]" />
          </button>
        }
      />
      <TooltipContent>{reason}</TooltipContent>
    </Tooltip>
  );
}
