import { FileTextIcon, FileXIcon, LinkIcon, type LucideIcon } from "lucide-react";
import { useSearchParams } from "react-router";
import type { CardTree, ProjectTree, TreeMaterial } from "#core/services/tree.ts";
import { t } from "#core/utils/i18n.ts";
import { docUrl, fileIcon } from "../files.ts";
import { epicUrl } from "../open-epics.ts";
import type { LoadedTree } from "../page-error.ts";
import { Tooltip, TooltipContent, TooltipTrigger } from "../ui/tooltip.tsx";
import {
  Tree,
  TreeFold,
  TreeGroup,
  TreeItem,
  TreeMessage,
  TreeMore,
  TreeNested,
  TreeRoot,
  TreeScroll,
} from "../ui/tree.tsx";
import { pageErrorTitle } from "./error-page.tsx";

// 侧栏下半的树: 同一时刻只有一项是选中的样子, 打开的文档在树里就是它, 不在就是它所属的卡片、Task、版本

/** 资料超过这么多项时先收起后面的 */
const FEW = 7;

/** 画一份本地文件, owner 是它所属页面的地址 */
function FileItem({
  owner,
  path,
  missing,
  icon: Icon,
  current,
  children,
}: {
  owner: string;
  path: string;
  missing: boolean;
  icon: LucideIcon;
  current: boolean;
  children: string;
}) {
  const to = docUrl(owner, path);
  if (!missing) {
    return (
      <TreeItem to={to} current={current} icon={<Icon />}>
        {children}
      </TreeItem>
    );
  }
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <TreeItem to={to} current={current} muted icon={<FileXIcon />}>
            {children}
          </TreeItem>
        }
      />
      <TooltipContent>{t("web.tree.fileNotFound")}</TooltipContent>
    </Tooltip>
  );
}

function MaterialItem({
  owner,
  material,
  doc,
}: {
  owner: string;
  material: TreeMaterial;
  doc: string | undefined;
}) {
  switch (material.kind) {
    case "link":
      return (
        <TreeItem to={material.url} target="_blank" rel="noreferrer" icon={<LinkIcon />}>
          {material.name}
        </TreeItem>
      );
    case "file":
      return (
        <FileItem
          owner={owner}
          path={material.path}
          missing={material.missing}
          icon={fileIcon(material.name)}
          current={material.path === doc}
        >
          {material.name}
        </FileItem>
      );
  }
}

/** 打开的文档在这些资料里就返回它 */
function docIn(materials: TreeMaterial[], doc: string | null | undefined): string | undefined {
  const found = materials.some((material) => material.kind === "file" && material.path === doc);
  return found ? (doc ?? undefined) : undefined;
}

/** 画一组资料, doc 是里面正打开的一份 */
function MaterialGroup({
  name,
  defaultOpen,
  owner,
  materials,
  doc,
}: {
  name: string;
  defaultOpen: boolean;
  owner: string;
  materials: TreeMaterial[];
  doc: string | undefined;
}) {
  const draw = (items: TreeMaterial[]) =>
    items.map((material, index) => (
      // biome-ignore lint/suspicious/noArrayIndexKey: 同一份资料可以登记两次
      <MaterialItem key={index} owner={owner} material={material} doc={doc} />
    ));
  const more = materials.slice(FEW);
  return (
    <TreeGroup defaultOpen={defaultOpen} current={doc} name={name} count={materials.length}>
      {draw(materials.slice(0, FEW))}
      {more.length > 0 && (
        <TreeMore current={docIn(more, doc)} name={t("web.tree.showAll")}>
          {draw(more)}
        </TreeMore>
      )}
    </TreeGroup>
  );
}

/** 画正打开的 Task 下面的交接单和实施文档 */
function TaskDocs({
  owner,
  task,
  doc,
}: {
  owner: string;
  task: NonNullable<CardTree["openTask"]>;
  doc: string | null;
}) {
  const { handoff, implementation } = task;
  return (
    <TreeNested>
      <FileItem owner={owner} {...handoff} icon={FileTextIcon} current={handoff.path === doc}>
        {t("web.tree.handoff")}
      </FileItem>
      <FileItem
        owner={owner}
        {...implementation}
        icon={FileTextIcon}
        current={implementation.path === doc}
      >
        {t("web.tree.implementation")}
      </FileItem>
    </TreeNested>
  );
}

function CardTreeView({ base, tree }: { base: string; tree: CardTree }) {
  const doc = useSearchParams()[0].get("path");
  const { openTask } = tree;
  const cardUrl = `${base}/cards/${tree.id}`;
  const material = openTask ? undefined : docIn(tree.materials, doc);
  const taskDoc = doc === openTask?.handoff.path || doc === openTask?.implementation.path;
  return (
    <Tree>
      <TreeRoot to={cardUrl} current={!openTask && material === undefined} name={tree.id}>
        {tree.title}
      </TreeRoot>
      <TreeScroll>
        <MaterialGroup
          name={t("web.tree.materials")}
          defaultOpen
          owner={cardUrl}
          materials={tree.materials}
          doc={material}
        />
        {tree.type !== "spike" && (
          <TreeGroup
            defaultOpen
            current={openTask?.id}
            name={t("web.tree.tasks")}
            count={tree.tasks.length}
          >
            {tree.tasks.map(({ id, title }) => {
              const to = `${base}/tasks/${id}`;
              const open = id === openTask?.id;
              return [
                <TreeItem
                  key={id}
                  to={to}
                  current={open && !taskDoc}
                >{`${id} ${title ?? ""}`}</TreeItem>,
                open && <TaskDocs key={`${id} docs`} owner={to} task={openTask} doc={doc} />,
              ];
            })}
          </TreeGroup>
        )}
      </TreeScroll>
    </Tree>
  );
}

function ProjectTreeView({ base, tree }: { base: string; tree: ProjectTree }) {
  const doc = useSearchParams()[0].get("path");
  const { unreleased, released, epics, materials, openVersion } = tree;
  const projectUrl = `${base}/project`;
  const drawVersions = (versions: ProjectTree["released"]) =>
    versions.map(({ id, label }) => (
      <TreeItem key={id} to={`${base}/versions/${id}`} current={id === openVersion}>
        {label}
      </TreeItem>
    ));
  return (
    <Tree>
      <TreeScroll>
        <TreeGroup
          defaultOpen
          current={openVersion}
          name={t("web.tree.versions")}
          count={unreleased.length + released.length}
        >
          {drawVersions(unreleased)}
          {released.length > 0 && (
            <TreeFold
              current={released.find(({ id }) => id === openVersion)?.id}
              name={t("web.tree.released", { number: released.length })}
            >
              {drawVersions(released)}
            </TreeFold>
          )}
        </TreeGroup>
        <TreeGroup current={undefined} name={t("web.tree.epics")} count={epics.length}>
          {epics.map(({ id, name }) => (
            <TreeItem key={id} to={epicUrl(base, id)}>
              {name}
            </TreeItem>
          ))}
        </TreeGroup>
        <MaterialGroup
          name={t("web.tree.productDocs")}
          defaultOpen={false}
          owner={projectUrl}
          materials={materials}
          doc={openVersion ? undefined : docIn(materials, doc)}
        />
      </TreeScroll>
    </Tree>
  );
}

/** 画树, 换了卡片时展开和收起重新来 */
export function SidebarTree({ base, tree }: { base: string; tree: LoadedTree }) {
  switch (tree.kind) {
    case "card":
      return <CardTreeView key={tree.id} base={base} tree={tree} />;
    case "project":
      return <ProjectTreeView base={base} tree={tree} />;
    case "error":
      return <TreeMessage>{pageErrorTitle(tree.error)}</TreeMessage>;
  }
}
