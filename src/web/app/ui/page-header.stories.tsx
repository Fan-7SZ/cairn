import type { Meta, StoryObj } from "@storybook/react-vite";
import { EllipsisIcon } from "lucide-react";
import { t } from "#core/utils/i18n.ts";
import { Button, IconButton } from "./button.tsx";
import {
  PageHeader,
  PageHeaderActions,
  PageHeaderBar,
  PageHeaderId,
  PageHeaderParent,
  PageHeaderPath,
  PageHeaderReason,
  PageHeaderStep,
  PageHeaderTitle,
} from "./page-header.tsx";
import { StoryColumn, StoryRouter } from "./story.tsx";

export default { title: "页面/页头" } satisfies Meta;

function More() {
  return (
    <IconButton variant="outline" aria-label={t("web.designSystem.sample.more")}>
      <EllipsisIcon />
    </IconButton>
  );
}

export const Card: StoryObj = {
  name: "编号、按钮、标题",
  render: () => (
    <PageHeader>
      <PageHeaderBar>
        <PageHeaderId>C118</PageHeaderId>
        <PageHeaderActions>
          <Button variant="outline">{t("web.designSystem.sample.cancel")}</Button>
          <Button>{t("web.designSystem.sample.done")}</Button>
          <More />
        </PageHeaderActions>
      </PageHeaderBar>
      <PageHeaderTitle>设计系统补齐语义组件，业务视图不再用 Box 自己拼</PageHeaderTitle>
    </PageHeader>
  ),
};

export const Task: StoryObj = {
  name: "有上一层，按钮不能点",
  render: () => (
    <StoryRouter>
      <PageHeader>
        <PageHeaderBar>
          <PageHeaderId parent={<PageHeaderParent to="/">C149</PageHeaderParent>}>
            T358
          </PageHeaderId>
          <PageHeaderActions>
            <PageHeaderReason>{t("web.designSystem.sample.notDeveloping")}</PageHeaderReason>
            <Button disabled>{t("web.designSystem.sample.done")}</Button>
            <More />
          </PageHeaderActions>
        </PageHeaderBar>
        <PageHeaderTitle>
          手测清单改成版本编号，标题很长放不下的时候折到下一行，不省略，编号和按钮留在上面一行，不会被标题挤走
        </PageHeaderTitle>
      </PageHeader>
    </StoryRouter>
  ),
};

export const Narrow: StoryObj = {
  name: "窄的时候，原因换到按钮下面",
  render: () => (
    <StoryColumn>
      <PageHeader>
        <PageHeaderBar>
          <PageHeaderId>C118</PageHeaderId>
          <PageHeaderActions>
            <PageHeaderReason>
              还有 3 个 Task 未结束，依赖的 C117、C116 也未结束，先等它们
            </PageHeaderReason>
            <Button variant="outline">{t("web.designSystem.sample.cancel")}</Button>
            <Button disabled>{t("web.designSystem.sample.done")}</Button>
            <More />
          </PageHeaderActions>
        </PageHeaderBar>
        <PageHeaderTitle>设计系统补齐语义组件</PageHeaderTitle>
      </PageHeader>
    </StoryColumn>
  ),
};

export const Wrapped: StoryObj = {
  name: "窄的时候，按钮换到编号下面",
  render: () => (
    <StoryColumn>
      <StoryRouter>
        <PageHeader>
          <PageHeaderBar>
            <PageHeaderId parent={<PageHeaderParent to="/">C149</PageHeaderParent>}>
              T358
            </PageHeaderId>
            <PageHeaderActions>
              <Button variant="outline">退回</Button>
              <Button variant="outline">提交核对结果</Button>
              <Button>{t("web.designSystem.sample.done")}</Button>
              <More />
            </PageHeaderActions>
          </PageHeaderBar>
          <PageHeaderTitle>设计系统补齐语义组件</PageHeaderTitle>
        </PageHeader>
      </StoryRouter>
    </StoryColumn>
  ),
};

export const WrappedPath: StoryObj = {
  name: "窄的时候，按钮换到路径下面",
  render: () => (
    <StoryColumn>
      <StoryRouter>
        <PageHeader>
          <PageHeaderBar>
            <PageHeaderPath>
              <PageHeaderParent to="/">T358</PageHeaderParent>
              <PageHeaderStep>核对记录</PageHeaderStep>
              <PageHeaderStep current>第 1 轮</PageHeaderStep>
            </PageHeaderPath>
            <PageHeaderActions>
              <Button variant="outline">用编辑器打开</Button>
              <Button variant="outline">编辑</Button>
            </PageHeaderActions>
          </PageHeaderBar>
        </PageHeader>
      </StoryRouter>
    </StoryColumn>
  ),
};

export const Locked: StoryObj = {
  name: "标题带锁，短的和折行的",
  render: () => (
    <>
      <PageHeaderTitle lock={t("web.lock.verified")}>V2</PageHeaderTitle>
      <PageHeaderTitle lock={t("web.lock.done")}>
        手测清单改成版本编号，标题很长放不下的时候折到下一行，不省略，锁跟在最后一个字的后面，拖动窗口的边，锁不会一个人掉到下一行
      </PageHeaderTitle>
    </>
  ),
};

export const Released: StoryObj = {
  name: "标题后面带编号和锁",
  render: () => (
    <PageHeaderTitle note="V1" lock={t("web.lock.released")}>
      0.1.0
    </PageHeaderTitle>
  ),
};
