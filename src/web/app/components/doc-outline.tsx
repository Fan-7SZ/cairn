import { useLocation } from "react-router";
import { t } from "#core/utils/i18n.ts";
import { useCurrentHeading } from "../current-heading.ts";
import type { Heading } from "../markdown-plugins.ts";
import { Outline, OutlineLink } from "../ui/outline.tsx";

// 正文右边的本页目录, 往下滚时标出现在这一节

/** 画本页目录, 还没到第一节时标第一节 */
export function DocOutline({ headings }: { headings: Heading[] }) {
  const { search } = useLocation();
  const current = useCurrentHeading(headings) ?? headings[0]?.id;
  return (
    <Outline name={t("web.doc.outline")}>
      {headings.map(({ id, text, level }) => (
        <OutlineLink
          key={id}
          to={{ search, hash: encodeURIComponent(id) }}
          current={id === current}
          indented={level === 3}
        >
          {text}
        </OutlineLink>
      ))}
    </Outline>
  );
}
