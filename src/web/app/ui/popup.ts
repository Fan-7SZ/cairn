// 菜单和下拉选择展开以后共用的样子

export const popupClass =
  "max-h-(--available-height) max-w-(--available-width) origin-(--transform-origin) overflow-x-hidden overflow-y-auto rounded-lg bg-popover text-popover-foreground shadow-md ring-1 ring-foreground/10 duration-100 outline-none data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 data-[side=bottom]:slide-in-from-top-2 data-[side=top]:slide-in-from-bottom-2";

export const popupGroupClass = "p-1 not-first:border-t";

export const popupItemClass =
  "flex min-h-7 cursor-default items-center gap-1.5 rounded-md px-1.5 py-1 text-sm outline-none select-none focus:bg-accent data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0";

export const popupCheckClass = "ml-auto flex size-4 shrink-0 items-center";

export const popupLabelClass = "flex min-h-7 items-center px-1.5 text-muted-foreground";
