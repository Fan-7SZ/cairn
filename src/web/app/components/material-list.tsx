import { FileXIcon, LinkIcon } from "lucide-react";
import { fileName, isUrl, urlHost } from "#core/domain/links.ts";
import type { Material } from "#core/domain/materials.ts";
import { t } from "#core/utils/i18n.ts";
import { docUrl, fileIcon } from "../files.ts";
import { Badge } from "../ui/badge.tsx";
import { ListItemLink, ListItemText } from "../ui/list.tsx";
import { Body } from "../ui/text.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "../ui/tooltip.tsx";
import { ItemList, type ItemListActions } from "./item-list.tsx";

// 资料、产品层文档的列表

/** 描述列表里的一项资料, missing 是本地文件不存在 */
export type ListedMaterial = Material & { missing: boolean };

function MaterialMark({ source, missing }: ListedMaterial) {
  if (isUrl(source)) return <LinkIcon />;
  if (missing) return <FileXIcon />;
  const Icon = fileIcon(source);
  return <Icon />;
}

/** 画资料的名字, 链接开新标签页, 本地文件打开它的文档页 */
function MaterialLink({
  owner,
  material: { source, missing },
}: {
  owner: string;
  material: ListedMaterial;
}) {
  if (isUrl(source)) {
    return (
      <ListItemLink to={source} target="_blank" rel="noreferrer">
        <Body as="span" strong>
          {urlHost(source)}
        </Body>
      </ListItemLink>
    );
  }
  const link = (
    <ListItemLink to={docUrl(owner, source)}>
      <Body as="span" strong tone={missing ? "muted" : undefined}>
        {fileName(source)}
      </Body>
    </ListItemLink>
  );
  if (!missing) return link;
  return (
    <Tooltip>
      <TooltipTrigger render={link} />
      <TooltipContent>{t("web.tree.fileNotFound")}</TooltipContent>
    </Tooltip>
  );
}

/** 画一列资料, owner 是它们所属页面的地址 */
export function MaterialList({
  owner,
  materials,
  actions,
  limit,
}: {
  owner: string;
  materials: ListedMaterial[];
  actions?: ItemListActions;
  /** 超过几条先收起 */
  limit?: number;
}) {
  return (
    <ItemList items={materials} actions={actions} limit={limit}>
      {(material) => ({
        mark: <MaterialMark {...material} />,
        content: (
          <>
            {material.tag && <Badge variant="outline">{material.tag}</Badge>}
            <MaterialLink owner={owner} material={material} />
            {material.description && (
              <ListItemText>
                <Body as="span" tone="muted">
                  {material.description}
                </Body>
              </ListItemText>
            )}
          </>
        ),
      })}
    </ItemList>
  );
}
