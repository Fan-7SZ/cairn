import type { Meta, StoryObj } from "@storybook/react-vite";
import { EllipsisVerticalIcon, PencilIcon, Trash2Icon } from "lucide-react";
import type { ReactNode } from "react";
import { assigneeName } from "#core/domain/assignee.ts";
import { cardStateName } from "#core/domain/card.ts";
import { t } from "#core/utils/i18n.ts";
import { IconButton } from "./button.tsx";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "./dropdown-menu.tsx";
import { Focused } from "./story.tsx";

export default { title: "基础/菜单" } satisfies Meta;

/** 摆一个一进来就开着的菜单 */
function SampleMenu({
  size,
  children,
}: {
  size?: "small" | "medium" | "large" | "xlarge";
  children: ReactNode;
}) {
  return (
    <DropdownMenu defaultOpen modal={false}>
      <DropdownMenuTrigger
        render={
          <IconButton variant="outline" aria-label={t("web.designSystem.sample.more")}>
            <EllipsisVerticalIcon />
          </IconButton>
        }
      />
      <DropdownMenuContent size={size}>{children}</DropdownMenuContent>
    </DropdownMenu>
  );
}

export const Items: StoryObj = {
  name: "菜单项",
  render: () => {
    const text = t("web.designSystem.sample.edit");
    return (
      <SampleMenu size="medium">
        <DropdownMenuGroup>
          <DropdownMenuItem>{text}</DropdownMenuItem>
          <Focused>
            <DropdownMenuItem>{text}</DropdownMenuItem>
          </Focused>
          <DropdownMenuItem disabled>{text}</DropdownMenuItem>
          <DropdownMenuItem reason={t("web.designSystem.sample.notDeveloping")}>
            {text}
          </DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuGroup>
          <DropdownMenuItem variant="destructive">{text}</DropdownMenuItem>
          <Focused>
            <DropdownMenuItem variant="destructive">{text}</DropdownMenuItem>
          </Focused>
          <DropdownMenuItem variant="destructive" disabled>
            {text}
          </DropdownMenuItem>
          <DropdownMenuItem
            variant="destructive"
            reason={t("web.designSystem.sample.notDeveloping")}
          >
            {text}
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </SampleMenu>
    );
  },
};

export const RowActions: StoryObj = {
  name: "菜单/行操作",
  render: () => (
    <SampleMenu>
      <DropdownMenuGroup>
        <DropdownMenuItem>
          <PencilIcon />
          {t("web.designSystem.sample.edit")}
        </DropdownMenuItem>
        <DropdownMenuItem variant="destructive">
          <Trash2Icon />
          {t("web.designSystem.sample.remove")}
        </DropdownMenuItem>
      </DropdownMenuGroup>
    </SampleMenu>
  ),
};

export const HeaderMore: StoryObj = {
  name: "菜单/页头更多",
  render: () => (
    <SampleMenu>
      <DropdownMenuGroup>
        <DropdownMenuItem>{t("web.designSystem.sample.finish")}</DropdownMenuItem>
        <DropdownMenuItem>{t("web.designSystem.sample.delay")}</DropdownMenuItem>
      </DropdownMenuGroup>
      <DropdownMenuGroup>
        <DropdownMenuItem variant="destructive" disabled>
          {t("web.designSystem.sample.drop")}
        </DropdownMenuItem>
      </DropdownMenuGroup>
    </SampleMenu>
  ),
};

export const CheckResult: StoryObj = {
  name: "菜单/核对",
  render: () => (
    <SampleMenu size="medium">
      <DropdownMenuRadioGroup defaultValue="passed">
        <DropdownMenuRadioItem value="passed">
          {assigneeName({ assignee: "user", result: "passed" })}
        </DropdownMenuRadioItem>
        <DropdownMenuRadioItem value="failed">
          {assigneeName({ assignee: "user", result: "failed" })}
        </DropdownMenuRadioItem>
        <DropdownMenuRadioItem value="user">
          {assigneeName({ assignee: "user", result: null })}
        </DropdownMenuRadioItem>
      </DropdownMenuRadioGroup>
    </SampleMenu>
  ),
};

export const StateFilter: StoryObj = {
  name: "菜单/筛选状态",
  render: () => (
    <SampleMenu size="large">
      <DropdownMenuGroup>
        <DropdownMenuCheckboxItem defaultChecked>
          {cardStateName("developing")}
        </DropdownMenuCheckboxItem>
        <DropdownMenuCheckboxItem defaultChecked>
          {cardStateName("validating")}
        </DropdownMenuCheckboxItem>
        <DropdownMenuCheckboxItem>{cardStateName("discussing")}</DropdownMenuCheckboxItem>
      </DropdownMenuGroup>
      <DropdownMenuGroup>
        <DropdownMenuItem>{t("web.designSystem.sample.clear")}</DropdownMenuItem>
      </DropdownMenuGroup>
    </SampleMenu>
  ),
};

export const SwitchProject: StoryObj = {
  name: "菜单/切换项目",
  render: () => (
    <SampleMenu size="xlarge">
      <DropdownMenuGroup>
        <DropdownMenuLabel>{t("web.designSystem.sample.switchProject")}</DropdownMenuLabel>
        <DropdownMenuItem>shop</DropdownMenuItem>
        <DropdownMenuItem>blog</DropdownMenuItem>
      </DropdownMenuGroup>
    </SampleMenu>
  ),
};
