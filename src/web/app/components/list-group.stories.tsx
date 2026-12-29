import type { Meta, StoryObj } from "@storybook/react-vite";
import { EllipsisVerticalIcon } from "lucide-react";
import { action } from "storybook/actions";
import { t } from "#core/utils/i18n.ts";
import { IconButton } from "../ui/button.tsx";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../ui/dropdown-menu.tsx";
import { List, ListGroup } from "../ui/list.tsx";
import { StoryRouter } from "../ui/story.tsx";
import { CardItem } from "./work-item.tsx";

export default { title: "列表/分组行" } satisfies Meta;

function EpicMenu() {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger
        render={
          <IconButton variant="ghost" aria-label={t("web.list.more")}>
            <EllipsisVerticalIcon />
          </IconButton>
        }
      />
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={action("onEdit")}>{t("web.list.edit")}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export const Epics: StoryObj = {
  name: "分组，带说明和菜单",
  render: () => (
    <StoryRouter>
      <List>
        <ListGroup name="E4 视图" detail="看板和列表" end="2 张" actions={<EpicMenu />}>
          <CardItem indented to="/" id="C118" title="设计系统补齐语义组件" state="done" />
          <CardItem indented to="/" id="C117" title="edit 看板按 C115 的结构重写" state="done" />
        </ListGroup>
        <ListGroup
          name="E1 数据与规则核心"
          detail="状态怎么存、怎么改，说明很长的时候在这一行里省略，不会折行，右边的数量和菜单按钮留在原来的位置，不会被挤出去"
          end="1 张"
          actions={<EpicMenu />}
          defaultOpen={false}
        >
          <CardItem indented to="/" id="C90" title="文件监控" state="exploring" />
        </ListGroup>
      </List>
    </StoryRouter>
  ),
};

export const Version: StoryObj = {
  name: "版本里的卡片，带数量",
  render: () => (
    <StoryRouter>
      <List>
        <ListGroup name="未结束" detail="1">
          <CardItem to="/" id="C154" title="网页共用部分" state="developing" />
        </ListGroup>
        <ListGroup name="已结束" detail="2" end="完成 1，废弃 1" defaultOpen={false}>
          <CardItem to="/" id="C143" title="web UI 设计" state="done" />
          <CardItem to="/" id="C110" title="窄终端" state="dropped" />
        </ListGroup>
      </List>
    </StoryRouter>
  ),
};
