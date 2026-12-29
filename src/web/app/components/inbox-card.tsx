import { useState } from "react";
import type { CardType } from "#core/domain/card.ts";
import type { EditAccess } from "#core/services/context.ts";
import type { ObjectBrief } from "#core/services/related.ts";
import { t } from "#core/utils/i18n.ts";
import { Button } from "../ui/button.tsx";
import {
  PageHeader,
  PageHeaderActions,
  PageHeaderBar,
  PageHeaderId,
  PageHeaderReason,
} from "../ui/page-header.tsx";
import { PropertyControl, PropertyItem, PropertyList } from "../ui/property-list.tsx";
import { CardTypeSelect } from "./card-type-select.tsx";
import type { ListedMaterial } from "./material-list.tsx";
import { DependentsProperty, type EpicOption } from "./relation-properties.tsx";
import { SavedDescription, SavedMaterials, SavedTitle } from "./saved-content.tsx";
import { SavedEpic, SavedRelation } from "./saved-properties.tsx";
import { TypeProperty } from "./state-properties.tsx";

// 收件箱右边的当前这张

/** 描述当前这张卡片 */
export type CurrentCard = {
  id: string;
  type: CardType | null;
  title: string;
  description: string;
  materials: ListedMaterial[];
  epic: EpicOption | null;
  epics: EpicOption[];
  blockedBy: ObjectBrief[];
  dependents: ObjectBrief[];
  links: ObjectBrief[];
  access: EditAccess;
};

/** 画当前这张, 没有类型的先选一个才能接收, 选的只在接收时交出去 */
export function InboxCard({
  card,
  onAccept,
  onRemove,
}: {
  card: CurrentCard;
  onAccept: (type: CardType) => void;
  onRemove: () => void;
}) {
  const { id, epic, epics, blockedBy, dependents, links, access } = card;
  const [chosen, setChosen] = useState<CardType | null>(null);
  const type = card.type ?? chosen;
  const owner = { kind: "card", id } as const;
  return (
    <>
      <PageHeader>
        <PageHeaderBar>
          <PageHeaderId>{id}</PageHeaderId>
          <PageHeaderActions>
            {type === null && <PageHeaderReason>{t("web.inbox.chooseType")}</PageHeaderReason>}
            <Button variant="outline" onClick={onRemove}>
              {t("web.step.remove")}
            </Button>
            <Button disabled={type === null} onClick={() => type !== null && onAccept(type)}>
              {t("web.inbox.accept")}
            </Button>
          </PageHeaderActions>
        </PageHeaderBar>
        <SavedTitle
          size="medium"
          target={{ ...owner, field: "title" }}
          value={card.title}
          access={access}
        />
        <SavedDescription
          target={{ ...owner, field: "description" }}
          value={card.description}
          access={access}
        />
      </PageHeader>
      <PropertyList>
        {card.type === null ? (
          <PropertyItem name={t("web.property.type")}>
            <PropertyControl>
              <CardTypeSelect
                label={t("web.property.type")}
                value={chosen}
                onValueChange={setChosen}
              />
            </PropertyControl>
          </PropertyItem>
        ) : (
          <TypeProperty type={card.type} />
        )}
        <SavedEpic card={id} epic={epic} epics={epics} />
        <SavedRelation owner={owner} kind="blockedBy" related={blockedBy} />
        <DependentsProperty dependents={dependents} />
        <SavedRelation owner={owner} kind="links" related={links} />
      </PropertyList>
      <SavedMaterials owner={owner} materials={card.materials} access={access} />
    </>
  );
}
