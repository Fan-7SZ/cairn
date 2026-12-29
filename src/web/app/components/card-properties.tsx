import type { Assignment } from "#core/domain/assignee.ts";
import type { CardState, CardType } from "#core/domain/card.ts";
import type { ObjectBrief } from "#core/services/related.ts";
import { DependentsProperty, type EpicOption } from "./relation-properties.tsx";
import { SavedEpic, SavedRelation } from "./saved-properties.tsx";
import { HintedCardStateBadge, MarkBadge } from "./state-badge.tsx";
import {
  type CardVersion,
  CheckProperty,
  StateProperty,
  TypeProperty,
  VersionProperty,
} from "./state-properties.tsx";

/** 描述卡片的属性要的内容 */
export type CardPropertiesData = {
  id: string;
  type: CardType | null;
  state: CardState;
  delayed: boolean;
  /** 谁在核, 没标过是 null */
  assignment: Assignment | null;
  version: CardVersion;
  epic: EpicOption | null;
  epics: EpicOption[];
  blockedBy: ObjectBrief[];
  dependents: ObjectBrief[];
  links: ObjectBrief[];
};

/** 画卡片的属性, 放进 PropertyList */
export function CardProperties({ card }: { card: CardPropertiesData }) {
  const { id, state } = card;
  const owner = { kind: "card", id } as const;
  return (
    <>
      <StateProperty>
        <HintedCardStateBadge state={state} />
        {card.delayed && <MarkBadge mark="delayed" />}
      </StateProperty>
      {state === "validating" && <CheckProperty assignment={card.assignment} />}
      <TypeProperty type={card.type} />
      <VersionProperty version={card.version} />
      <SavedEpic card={id} epic={card.epic} epics={card.epics} />
      <SavedRelation owner={owner} kind="blockedBy" related={card.blockedBy} />
      <DependentsProperty dependents={card.dependents} />
      <SavedRelation owner={owner} kind="links" related={card.links} />
    </>
  );
}
