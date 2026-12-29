import type { Item } from "#core/domain/items.ts";
import type { EditAccess } from "#core/services/context.ts";
import type { TreeFile } from "#core/services/tree.ts";
import { useOwnerUrl } from "../edit.ts";
import { PageHeader, PageHeaderBar, PageHeaderId, PageHeaderParent } from "../ui/page-header.tsx";
import { PropertyList } from "../ui/property-list.tsx";
import type { ListedMaterial } from "./material-list.tsx";
import { PreviewActions } from "./preview-actions.tsx";
import { SavedDescription, SavedItems, SavedMaterials, SavedTitle } from "./saved-content.tsx";
import { TaskDocsSection } from "./task-docs-section.tsx";
import { TaskProperties, type TaskPropertiesData } from "./task-properties.tsx";

// Task 列表右边的预览

/** 描述预览的 Task */
export type PreviewedTask = TaskPropertiesData & {
  title: string;
  description: string;
  handoff: TreeFile;
  implementation: TreeFile;
  materials: ListedMaterial[];
  verification: Item[];
  /** 验证方式里写到的真有的文件 */
  files: string[];
  access: EditAccess;
};

/** 画预览的 Task, 能改内容, 不能推进状态 */
export function TaskPreview({ task, onClose }: { task: PreviewedTask; onClose: () => void }) {
  const { id, card, access } = task;
  const owner = { kind: "task", id } as const;
  const url = useOwnerUrl(owner);
  const cardUrl = useOwnerUrl({ kind: "card", id: card });
  return (
    <>
      <PageHeader>
        <PageHeaderBar>
          <PageHeaderId parent={<PageHeaderParent to={cardUrl}>{card}</PageHeaderParent>}>
            {id}
          </PageHeaderId>
          <PreviewActions url={url} onClose={onClose} />
        </PageHeaderBar>
        <SavedTitle
          size="medium"
          target={{ ...owner, field: "title" }}
          value={task.title}
          access={access}
        />
        <SavedDescription
          target={{ ...owner, field: "description" }}
          value={task.description}
          access={access}
        />
      </PageHeader>
      <PropertyList>
        <TaskProperties task={task} />
      </PropertyList>
      <TaskDocsSection owner={url} handoff={task.handoff} implementation={task.implementation} />
      <SavedMaterials owner={owner} materials={task.materials} access={access} />
      <SavedItems owner={owner} items={task.verification} files={task.files} access={access} />
    </>
  );
}
