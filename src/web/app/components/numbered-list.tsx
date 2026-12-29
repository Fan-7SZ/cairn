import type { Item } from "#core/domain/items.ts";
import { fileName, splitLinks, type TextPart } from "#core/domain/links.ts";
import { docUrl } from "../files.ts";
import { Badge } from "../ui/badge.tsx";
import { InlineLink } from "../ui/link.tsx";
import { ListItemContent, ListItemLabel } from "../ui/list.tsx";
import { Body } from "../ui/text.tsx";
import { ItemList, type ItemListActions } from "./item-list.tsx";

// 验收标准、验证方式、怎样算达成的列表

/** 描述里面的路径在哪打开: owner 是所属页面的地址, files 是真有的文件, newTab 时开新标签页 */
type LinkTarget = { owner: string; files: string[]; newTab?: boolean };

function LinkedPart({ owner, files, newTab, part }: LinkTarget & { part: TextPart }) {
  switch (part.kind) {
    case "text":
      return part.text;
    case "url":
      return (
        <InlineLink to={part.url} target="_blank" rel="noreferrer">
          {part.url}
        </InlineLink>
      );
    case "path":
      if (!files.includes(part.path)) return part.path;
      return (
        <InlineLink to={docUrl(owner, part.path)} target={newTab ? "_blank" : undefined}>
          {fileName(part.path)}
        </InlineLink>
      );
  }
}

/** 画一句话, 里面的网址和真有的文件能点, 文件只写文件名 */
function LinkedText({ children, ...target }: LinkTarget & { children: string }) {
  return splitLinks(children).map((part, index) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: 同一个网址、路径可以写两次
    <LinkedPart key={index} {...target} part={part} />
  ));
}

/** 画一列带序号的内容 */
export function NumberedList({
  items,
  actions,
  ...target
}: LinkTarget & {
  items: Item[];
  actions?: ItemListActions;
}) {
  return (
    <ItemList items={items} actions={actions}>
      {(item, index) => {
        const { tag, text } = typeof item === "string" ? { tag: undefined, text: item } : item;
        return {
          mark: <Body as="span">{index + 1}</Body>,
          content: (
            <>
              {tag && (
                <ListItemLabel>
                  <Badge variant="outline">{tag}</Badge>
                </ListItemLabel>
              )}
              <ListItemContent>
                <Body as="span">
                  <LinkedText {...target}>{text}</LinkedText>
                </Body>
              </ListItemContent>
            </>
          ),
        };
      }}
    </ItemList>
  );
}
