import { currentLanguage, type Language, t } from "#core/utils/i18n.ts";
import { GuideView } from "../components/guide-view.tsx";
import { en } from "../guide/en.tsx";
import { zhCN } from "../guide/zh-CN.tsx";

/** 取一种语言的正文 */
function guideIn(language: Language) {
  switch (language) {
    case "en":
      return en;
    case "zh-CN":
      return zhCN;
  }
}

export default function GuidePage() {
  return (
    <>
      <title>{t("web.page.guide")}</title>
      <GuideView guide={guideIn(currentLanguage())} />
    </>
  );
}
