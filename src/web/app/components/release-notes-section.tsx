import { t } from "#core/utils/i18n.ts";
import { Section, SectionHeader, SectionText, SectionTitle } from "../ui/section.tsx";

// 已发布版本的版本说明一整节

/** 画发布时写的版本说明, 照原来的换行 */
export function ReleaseNotesSection({ notes }: { notes: string }) {
  return (
    <Section>
      <SectionHeader>
        <SectionTitle>{t("web.section.releaseNotes")}</SectionTitle>
      </SectionHeader>
      <SectionText>{notes}</SectionText>
    </Section>
  );
}
