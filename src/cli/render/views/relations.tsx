import { Text } from "ink";
import { cardStateName } from "../../../domain/card.ts";
import { taskStateName } from "../../../domain/task.ts";
import type { EndedOf, TitleOf } from "../../../services/briefs.ts";
import type { DependencyNode } from "../../../store/db/blocks.ts";
import { Tree, TreeItem, TreeItemLabel, TreeSub } from "./shared/tree.tsx";
import { Id } from "./shared/units.tsx";

// 依赖关系的 Ink 视图

/** 限定依赖树里的标题最多几个字符 */
const TREE_TITLE_MAX = 30;

/** 把文字截到 max 个字符 */
function truncateChars(text: string, max: number): string {
  const chars = [...text];
  return chars.length <= max ? text : `${chars.slice(0, max - 1).join("")}…`;
}

type NodeProps = {
  currentId: string;
  titleOf: TitleOf;
  endedOf: EndedOf;
};

/** 画出依赖树里一个节点那一行的内容 */
function DependencyLabel({ id, currentId, titleOf, endedOf }: NodeProps & { id: string }) {
  const title = titleOf(id);
  const short = title === null ? "" : ` ${truncateChars(title, TREE_TITLE_MAX)}`;
  if (id === currentId) return <Text inverse>{` ${id}${short} `}</Text>;
  const ended = endedOf(id);
  if (ended === null) {
    return (
      <>
        <Id>{id}</Id>
        {short}
      </>
    );
  }
  const name = id.startsWith("T") ? taskStateName(ended) : cardStateName(ended);
  return <Text dimColor>{`${id}${short} (${name})`}</Text>;
}

/** 画出依赖树的一个节点和它下面的几层 */
function DependencyItem({ node, ...props }: NodeProps & { node: DependencyNode }) {
  return (
    <TreeItem>
      <TreeItemLabel>
        <DependencyLabel id={node.id} {...props} />
      </TreeItemLabel>
      {node.children.length > 0 && (
        <TreeSub>
          {node.children.map((child) => (
            <DependencyItem key={child.id} node={child} {...props} />
          ))}
        </TreeSub>
      )}
    </TreeItem>
  );
}

export type DependencyTreeProps = NodeProps & {
  roots: DependencyNode[];
};

/** 画出详情页依赖段的树 */
export function DependencyTree({ roots, ...props }: DependencyTreeProps) {
  return (
    <Tree>
      {roots.map((node) => (
        <DependencyItem key={node.id} node={node} {...props} />
      ))}
    </Tree>
  );
}
