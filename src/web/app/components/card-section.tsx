import { useParams } from "react-router";
import { TERMINAL_STATES } from "#core/domain/card.ts";
import type { CardBrief } from "#core/services/briefs.ts";
import { t } from "#core/utils/i18n.ts";
import { useOwnerUrl } from "../edit.ts";
import { TextLink } from "../ui/link.tsx";
import { List, ListEmpty, ListGroup, ListItemEnd } from "../ui/list.tsx";
import { Section, SectionCount, SectionHeader, SectionTitle } from "../ui/section.tsx";
import { CardItem } from "./work-item.tsx";

// 版本里的卡片一整节

function CardLinkItem({ id, title, state }: CardBrief) {
  return <CardItem to={useOwnerUrl({ kind: "card", id })} id={id} title={title} state={state} />;
}

/** 画一组卡片, end 是靠右的说明 */
function CardGroup({
  name,
  cards,
  end,
  defaultOpen,
}: {
  name: string;
  cards: CardBrief[];
  end?: string;
  defaultOpen?: boolean;
}) {
  return (
    <ListGroup name={name} detail={cards.length} end={end} defaultOpen={defaultOpen}>
      {cards.map((card) => (
        <CardLinkItem key={card.id} {...card} />
      ))}
    </ListGroup>
  );
}

/** 画去挑卡片的链接, 打开卡片列表页, 只列可以开工的 */
function PickCardsLink() {
  const { project } = useParams();
  return (
    <ListItemEnd>
      <TextLink to={`/${project}/pool?state=ready`}>{t("web.version.pickCards")}</TextLink>
    </ListItemEnd>
  );
}

/** 画版本里的卡片, 分成未结束和已结束两组, 已结束的先收起; canPick 是还能往里挑, 没有卡片时给出链接 */
export function CardSection({ cards, canPick }: { cards: CardBrief[]; canPick: boolean }) {
  const open = cards.filter(({ state }) => !TERMINAL_STATES.includes(state));
  const done = cards.filter(({ state }) => state === "done").length;
  const dropped = cards.filter(({ state }) => state === "dropped").length;
  const ended = cards.filter(({ state }) => TERMINAL_STATES.includes(state));
  return (
    <Section>
      <SectionHeader>
        <SectionTitle>{t("web.section.cards")}</SectionTitle>
        {cards.length > 0 && <SectionCount>{cards.length}</SectionCount>}
      </SectionHeader>
      <List>
        {open.length > 0 && <CardGroup name={t("web.version.openCards")} cards={open} />}
        {ended.length > 0 && (
          <CardGroup
            name={t("web.version.endedCards")}
            cards={ended}
            end={t("web.version.endedCounts", { done, dropped })}
            defaultOpen={false}
          />
        )}
        {cards.length === 0 && (
          <ListEmpty action={canPick && <PickCardsLink />}>{t("web.list.none")}</ListEmpty>
        )}
      </List>
    </Section>
  );
}
