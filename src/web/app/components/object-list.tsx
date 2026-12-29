import type { Assignment } from "#core/domain/assignee.ts";
import type { ObjectBrief } from "#core/services/related.ts";
import { List, ListItem, ListItemEnd, ListItemId, ListItemText } from "../ui/list.tsx";
import { Body } from "../ui/text.tsx";
import { ObjectStateBadge } from "./object-picker.tsx";
import { AssignmentBadge } from "./state-badge.tsx";

// 弹框里只看不点的一列卡片和 Task

/** 描述列出来的一张卡片或一个 Task, 有人在做的带上标记 */
export type ListedObject = ObjectBrief & { assignment?: Assignment };

/** 画一列卡片和 Task: 编号、标题、谁在做、状态 */
export function ObjectList({ objects }: { objects: ListedObject[] }) {
  return (
    <List>
      {objects.map((object) => (
        <ListItem key={object.id}>
          <ListItemId>{object.id}</ListItemId>
          <ListItemText>
            <Body as="span">{object.title}</Body>
          </ListItemText>
          <ListItemEnd>
            {object.assignment && <AssignmentBadge assignment={object.assignment} />}
            <ObjectStateBadge object={object} />
          </ListItemEnd>
        </ListItem>
      ))}
    </List>
  );
}
