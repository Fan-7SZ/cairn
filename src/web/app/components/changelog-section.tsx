import { t } from "#core/utils/i18n.ts";
import { Section, SectionHeader, SectionTitle } from "../ui/section.tsx";
import { MaterialList } from "./material-list.tsx";

// 已发布版本的变更记录一整节

/** 画变更记录, 点了打开 release.md; owner 是版本页的地址, path 是 null 时文件不在 */
export function ChangelogSection({ owner, path }: { owner: string; path: string | null }) {
  return (
    <Section>
      <SectionHeader>
        <SectionTitle>{t("web.section.changelog")}</SectionTitle>
      </SectionHeader>
      <MaterialList
        owner={owner}
        materials={path === null ? [] : [{ source: path, missing: false }]}
      />
    </Section>
  );
}
