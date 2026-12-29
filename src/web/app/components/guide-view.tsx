import { Fragment, type ReactNode, useMemo } from "react";
import { t } from "#core/utils/i18n.ts";
import { useCurrentHeading } from "../current-heading.ts";
import {
  GuideAside,
  GuideHeading,
  GuideLink,
  GuidePage,
  GuideTitle,
  GuideTop,
} from "../ui/guide.tsx";
import { PageBrand, PageFrame } from "../ui/page.tsx";
import { Logo } from "./logo.tsx";

// 使用文档页: 目录和正文, 标题都从同一份内容里取

/** 描述一节: id 是网址里 # 后面的, 每种语言一样 */
type GuideSection = { id: string; title: string; body: ReactNode };

/** 描述一种语言的使用文档: 开头的话, 和各个大节, 大节里先是自己的话再是小节 */
export type Guide = {
  title: string;
  intro: ReactNode;
  chapters: (GuideSection & { sections: GuideSection[] })[];
};

/** 画使用文档页 */
export function GuideView({ guide: { title, intro, chapters } }: { guide: Guide }) {
  const headings = useMemo(
    () => chapters.flatMap((chapter) => [chapter, ...chapter.sections]),
    [chapters],
  );
  const current = useCurrentHeading(headings);
  const brand = <PageBrand logo={<Logo />}>{t("web.page.guide")}</PageBrand>;
  const contents = t("web.guide.contents");
  const link = ({ id, title }: GuideSection, indented: boolean, follow: boolean) => (
    <GuideLink
      key={id}
      to={{ hash: id }}
      current={id === current}
      indented={indented}
      follow={follow}
    >
      {title}
    </GuideLink>
  );
  const links = (follow: boolean) =>
    chapters.flatMap((chapter) => [
      link(chapter, false, follow),
      ...chapter.sections.map((section) => link(section, true, follow)),
    ]);
  return (
    <PageFrame>
      <GuideAside brand={brand} name={contents}>
        {links(true)}
      </GuideAside>
      <GuidePage
        top={
          // 这里的目录跟着页面滚, 标到哪一条都不能让它露出来, 不然页面会跳回上面
          <GuideTop brand={brand} name={contents}>
            {links(false)}
          </GuideTop>
        }
      >
        <GuideTitle>{title}</GuideTitle>
        {intro}
        {chapters.map(({ id, title, body, sections }) => (
          <Fragment key={id}>
            <GuideHeading level={2} id={id}>
              {title}
            </GuideHeading>
            {body}
            {sections.map((section) => (
              <Fragment key={section.id}>
                <GuideHeading level={3} id={section.id}>
                  {section.title}
                </GuideHeading>
                {section.body}
              </Fragment>
            ))}
          </Fragment>
        ))}
      </GuidePage>
    </PageFrame>
  );
}
