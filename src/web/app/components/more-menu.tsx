import { EllipsisIcon } from "lucide-react";
import type { ReactNode } from "react";
import { t } from "#core/utils/i18n.ts";
import { IconButton } from "../ui/button.tsx";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "../ui/dropdown-menu.tsx";

/** 画页头上的 ⋯ 和点开的菜单, children 是菜单里的几组 */
export function MoreMenu({ children }: { children: ReactNode }) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger
        render={
          <IconButton variant="outline" aria-label={t("web.list.more")}>
            <EllipsisIcon />
          </IconButton>
        }
      />
      <DropdownMenuContent align="end">{children}</DropdownMenuContent>
    </DropdownMenu>
  );
}
