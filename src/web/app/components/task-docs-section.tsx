import { FileTextIcon } from "lucide-react";
import type { TreeFile } from "#core/services/tree.ts";
import { t } from "#core/utils/i18n.ts";
import { docUrl } from "../files.ts";
import { List, ListItem, ListItemEnd, ListItemLink, ListItemMark } from "../ui/list.tsx";
import { Section, SectionHeader, SectionTitle } from "../ui/section.tsx";
import { Body } from "../ui/text.tsx";

// 交接单和实施文档一整节

/** 画一份文档, 整行能点; 文件不存在时写暂无, 不能点 */
function TaskDocItem({ owner, doc, name }: { owner: string; doc: TreeFile; name: string }) {
  return (
    <ListItem interactive={!doc.missing}>
      <ListItemMark>
        <FileTextIcon />
      </ListItemMark>
      {doc.missing ? (
        <>
          <Body as="span" tone="muted">
            {name}
          </Body>
          <ListItemEnd>
            <Body as="span" tone="muted">
              {t("web.list.none")}
            </Body>
          </ListItemEnd>
        </>
      ) : (
        <ListItemLink to={docUrl(owner, doc.path)}>
          <Body as="span" strong>
            {name}
          </Body>
        </ListItemLink>
      )}
    </ListItem>
  );
}

/** 画 Task 的交接单和实施文档, owner 是 Task 页的地址 */
export function TaskDocsSection({
  owner,
  handoff,
  implementation,
}: {
  owner: string;
  handoff: TreeFile;
  implementation: TreeFile;
}) {
  return (
    <Section>
      <SectionHeader>
        <SectionTitle>{t("web.section.taskDocs")}</SectionTitle>
      </SectionHeader>
      <List>
        <TaskDocItem owner={owner} doc={handoff} name={t("web.tree.handoff")} />
        <TaskDocItem owner={owner} doc={implementation} name={t("web.tree.implementation")} />
      </List>
    </Section>
  );
}
