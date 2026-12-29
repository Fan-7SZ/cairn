import { FolderIcon, PlusIcon } from "lucide-react";
import { useNavigate } from "react-router";
import { versionTypeName } from "#core/domain/version.ts";
import type { FocusVersion } from "#core/services/focus.ts";
import type { FoundProject } from "#core/services/web.ts";
import { t } from "#core/utils/i18n.ts";
import { focusText, useFocus } from "../focus.ts";
import {
  DropdownMenu,
  DropdownMenuBoxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuLink,
  DropdownMenuRow,
  DropdownMenuScrollGroup,
  DropdownMenuText,
  DropdownMenuTrigger,
} from "../ui/dropdown-menu.tsx";
import { SidebarCard, SidebarCardText } from "../ui/sidebar-parts.tsx";
import { Body } from "../ui/text.tsx";

/** 画菜单里的一个版本: 点它勾选、取消, 点「查看」打开它 */
function VersionRow({ base, version }: { base: string; version: FocusVersion }) {
  const { id, type } = version;
  const { checked, onChange } = useFocus(version);
  return (
    <DropdownMenuRow>
      <DropdownMenuBoxItem checked={checked} onCheckedChange={onChange}>
        <Body as="span">{id}</Body>
        <Body as="span" tone="muted">
          {versionTypeName(type)}
        </Body>
      </DropdownMenuBoxItem>
      <DropdownMenuLink
        to={`${base}/versions/${id}`}
        aria-label={t("web.sidebar.viewVersion", { id })}
      >
        {t("web.sidebar.view")}
      </DropdownMenuLink>
    </DropdownMenuRow>
  );
}

/** 描述能切换到哪些项目, 怎么切换 */
export type ProjectSwitch = {
  /** 除了当前这个, 最近打开的在前 */
  projects: FoundProject[];
  /** 选文件夹的窗口正开着 */
  choosing: boolean;
  onOpen: (path: string) => void;
  onChooseFolder: () => void;
  onNewProject: () => void;
};

/** 画侧栏顶上的项目卡片和点开的菜单, 读不出来时没有 versions */
export function ProjectMenu({
  id,
  title,
  versions,
  onNewVersion,
  switcher: { projects, choosing, onOpen, onChooseFolder, onNewProject },
}: {
  id: string;
  title: string;
  versions: FocusVersion[] | undefined;
  onNewVersion: () => void;
  switcher: ProjectSwitch;
}) {
  const navigate = useNavigate();
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger
        render={
          <SidebarCard>
            <SidebarCardText title={title}>{versions && focusText(versions)}</SidebarCardText>
          </SidebarCard>
        }
      />
      <DropdownMenuContent size="xlarge">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{t("web.sidebar.focusedVersions")}</DropdownMenuLabel>
          {versions?.length ? (
            versions.map((version) => (
              <VersionRow key={version.id} base={`/${id}`} version={version} />
            ))
          ) : (
            <DropdownMenuItem disabled>{t("web.sidebar.none")}</DropdownMenuItem>
          )}
          <DropdownMenuItem onClick={onNewVersion}>
            <PlusIcon />
            {t("web.sidebar.newVersion")}
          </DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuGroup>
          <DropdownMenuItem onClick={() => navigate(`/${id}/project`)}>
            {t("web.sidebar.projectDetail")}
          </DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuScrollGroup label={t("web.sidebar.switchProject")}>
          {projects.length === 0 && (
            <DropdownMenuItem disabled>{t("web.sidebar.none")}</DropdownMenuItem>
          )}
          {projects.map((project) => (
            <DropdownMenuItem key={project.id} onClick={() => onOpen(project.path)}>
              <DropdownMenuText>{project.title}</DropdownMenuText>
            </DropdownMenuItem>
          ))}
        </DropdownMenuScrollGroup>
        <DropdownMenuGroup>
          <DropdownMenuItem disabled={choosing} onClick={onChooseFolder}>
            <FolderIcon />
            {t("web.sidebar.openOtherProject")}
          </DropdownMenuItem>
          <DropdownMenuItem disabled={choosing} onClick={onNewProject}>
            <PlusIcon />
            {t("web.sidebar.newProject")}
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
