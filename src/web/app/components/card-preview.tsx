import type { Item } from "#core/domain/items.ts";
import type { EditAccess } from "#core/services/context.ts";
import { useOwnerUrl } from "../edit.ts";
import { PageHeader, PageHeaderBar, PageHeaderId } from "../ui/page-header.tsx";
import { PropertyList } from "../ui/property-list.tsx";
import { CardProperties, type CardPropertiesData } from "./card-properties.tsx";
import { lockReason } from "./lock-texts.ts";
import type { ListedMaterial } from "./material-list.tsx";
import { PreviewActions } from "./preview-actions.tsx";
import { SavedDescription, SavedItems, SavedMaterials, SavedTitle } from "./saved-content.tsx";
import { type ListedTask, TaskSection } from "./task-section.tsx";

// 卡片列表右边的预览

/** 描述预览的卡片 */
export type PreviewedCard = CardPropertiesData & {
  title: string;
  description: string;
  materials: ListedMaterial[];
  acceptance: Item[];
  /** 验收标准里写到的真有的文件 */
  files: string[];
  tasks: ListedTask[];
  access: EditAccess;
};

/** 画预览的卡片, 能改内容, 不能推进状态 */
export function CardPreview({ card, onClose }: { card: PreviewedCard; onClose: () => void }) {
  const { id, type, access } = card;
  const owner = { kind: "card", id } as const;
  return (
    <>
      <PageHeader>
        <PageHeaderBar>
          <PageHeaderId>{id}</PageHeaderId>
          <PreviewActions url={useOwnerUrl(owner)} onClose={onClose} />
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
        <CardProperties card={card} />
      </PropertyList>
      <SavedMaterials owner={owner} materials={card.materials} access={access} />
      {type !== "spike" && (
        <>
          <SavedItems owner={owner} items={card.acceptance} files={card.files} access={access} />
          <TaskSection tasks={card.tasks} lock={lockReason(access)} />
        </>
      )}
    </>
  );
}
