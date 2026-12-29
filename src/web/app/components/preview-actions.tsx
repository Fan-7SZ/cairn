import { XIcon } from "lucide-react";
import { t } from "#core/utils/i18n.ts";
import { IconButton, LinkButton } from "../ui/button.tsx";
import { PageHeaderActions } from "../ui/page-header.tsx";

/** 画预览页头上的两个按钮: 打开 url 那一页, 关闭预览 */
export function PreviewActions({ url, onClose }: { url: string; onClose: () => void }) {
  return (
    <PageHeaderActions>
      <LinkButton variant="outline" to={url}>
        {t("web.preview.open")}
      </LinkButton>
      <IconButton variant="ghost" aria-label={t("web.preview.close")} onClick={onClose}>
        <XIcon />
      </IconButton>
    </PageHeaderActions>
  );
}
