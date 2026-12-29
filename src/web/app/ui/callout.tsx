import { InfoIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Body } from "./text.tsx";

/** 画正文中间的提示卡片: 灰底, 第一行是加粗的标题 */
export function Callout({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div data-slot="callout" className="flex gap-2.5 rounded-[12px] bg-muted px-4 py-3.5">
      <span className="flex h-7 shrink-0 items-center">
        <InfoIcon className="size-4" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <Body size="large" strong>
          {title}
        </Body>
        <Body size="large">{children}</Body>
      </div>
    </div>
  );
}
