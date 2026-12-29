import type { EditTarget } from "../../../services/context.ts";
import {
  type Project,
  type ProjectEdit,
  ProjectEditSchema,
} from "../../../store/schemas/project.ts";
import { t } from "../../../utils/i18n.ts";
import { askEdit } from "./edit/board.tsx";
import type { EditViewInfo } from "./edit/model.ts";
import { MaterialTable } from "./items.tsx";
import { Page, PageContent, PageHeader, renderPage } from "./shared/page.tsx";
import { Section, SectionContent, SectionHeader, SectionTitle } from "./shared/section.tsx";
import { Wrapped } from "./shared/units.tsx";

// 项目描述的 Ink 视图和 project edit 的入口

/** 把 project show 的页面画成字符串 */
export function renderProject(project: Project, columns: number | undefined): string {
  return renderPage(
    <Page>
      <PageHeader>
        <Wrapped>{project.title}</Wrapped>
        <Wrapped>{project.description}</Wrapped>
      </PageHeader>
      <PageContent>
        <Section>
          <SectionHeader divider>
            <SectionTitle>{t("project.show.productDocs")}</SectionTitle>
          </SectionHeader>
          <SectionContent>
            <MaterialTable materials={project.materials} empty={t("project.show.noMaterials")} />
          </SectionContent>
        </Section>
      </PageContent>
    </Page>,
    columns,
  );
}

// ---------- project edit ----------

/** 描述 project edit 看板显示什么 */
export function projectEdit(): EditViewInfo<ProjectEdit> {
  return {
    noun: "Project",
    // 每个字段的 guide 在翻译文件里, 英文是用户定稿的, 一字不改
    fields: {
      title: { guide: t("project.editGuide.title"), kind: "text" },
      description: { guide: t("project.editGuide.description"), kind: "text" },
      materials: { guide: t("project.editGuide.materials"), kind: "materials" },
    },
  };
}

/** 打开 project edit 的看板, 没保存返回 null */
export function askProjectEdit(target: EditTarget<ProjectEdit>): Promise<ProjectEdit | null> {
  return askEdit({ ...target, schema: ProjectEditSchema }, projectEdit());
}
