import type { Ref } from "react";
import { useParams } from "react-router";
import { type CardType, cardTypeName } from "#core/domain/card.ts";
import { currentLanguage, t } from "#core/utils/i18n.ts";
import { Button } from "../ui/button.tsx";
import {
  List,
  ListEmpty,
  ListItem,
  ListItemActions,
  ListItemEnd,
  ListItemId,
  ListItemLink,
} from "../ui/list.tsx";
import { Section, SectionCount, SectionHeader, SectionTitle } from "../ui/section.tsx";
import { Body } from "../ui/text.tsx";
import type { EpicOption } from "./relation-properties.tsx";

// 收件箱左边的列表

/** 描述列表里的一张卡片 */
export type ListedCard = { id: string; title: string; type: CardType | null };

/** 描述一个分组下的几张, 未分组的 epic 是 null */
export type InboxGroup = { epic: EpicOption | null; cards: ListedCard[] };

/** 画一张卡片, 点了选中它 */
function CardRow({
  card: { id, title, type },
  current,
  linkRef,
}: {
  card: ListedCard;
  current: boolean;
  linkRef: Ref<HTMLAnchorElement> | undefined;
}) {
  const { project } = useParams();
  return (
    <ListItem interactive current={current}>
      <ListItemLink
        ref={linkRef}
        to={`/${project}/inbox/${id}`}
        aria-current={current ? "page" : undefined}
      >
        <ListItemId>{id}</ListItemId>
        <Body as="span">{title}</Body>
      </ListItemLink>
      <ListItemEnd>
        <Body as="span" tone="muted">
          {type === null ? t("web.select.placeholder") : cardTypeName(type, currentLanguage())}
        </Body>
      </ListItemEnd>
    </ListItem>
  );
}

/** 画按分组列出的卡片, current 是选中的编号, currentRef 接到选中的那一行 */
export function InboxList({
  groups,
  current,
  currentRef,
}: {
  groups: InboxGroup[];
  current: string | undefined;
  currentRef?: Ref<HTMLAnchorElement>;
}) {
  return groups.map(({ epic, cards }) => (
    <Section key={epic?.id ?? "none"}>
      <SectionHeader>
        <SectionTitle>
          {epic === null ? t("web.dialog.epic.none") : `${epic.id} ${epic.name}`}
        </SectionTitle>
        <SectionCount>{cards.length}</SectionCount>
      </SectionHeader>
      <List>
        {cards.map((card) => (
          <CardRow
            key={card.id}
            card={card}
            current={card.id === current}
            linkRef={card.id === current ? currentRef : undefined}
          />
        ))}
      </List>
    </Section>
  ));
}

/** 画空的收件箱, 右边是新建卡片的按钮 */
export function EmptyInbox({ onNewCard }: { onNewCard: () => void }) {
  return (
    <List>
      <ListEmpty
        action={
          <ListItemActions>
            <Button variant="outline" size="sm" onClick={onNewCard}>
              {t("web.sidebar.newCard")}
            </Button>
          </ListItemActions>
        }
      >
        {t("web.list.none")}
      </ListEmpty>
    </List>
  );
}
