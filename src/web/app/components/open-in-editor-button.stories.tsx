import type { Meta, StoryObj } from "@storybook/react-vite";
import { t } from "#core/utils/i18n.ts";
import type { SubmitResult } from "../submit-result.ts";
import { Toaster } from "../ui/sonner.tsx";
import { StoryRouter, StoryRow } from "../ui/story.tsx";
import { OpenInEditorButton, ShowInFolderButton } from "./open-in-editor-button.tsx";

export default { title: "页面/打开文件" } satisfies Meta;

const file = "/Users/me/code/shop/docs/spec.md";

/** 生成一种故事, 点哪个按钮都返回 result */
function openStory(name: string, result: () => SubmitResult): StoryObj {
  return {
    name,
    render: () => (
      <StoryRouter action={result}>
        <Toaster />
        <StoryRow>
          <OpenInEditorButton path={file} />
          <ShowInFolderButton path={file} />
        </StoryRow>
      </StoryRouter>
    ),
  };
}

export const Opened = openStory("打开了：页面不动", () => ({ kind: "done", value: null }));

export const NotFound = openStory("文件不存在：出一行提示", () => ({
  kind: "refused",
  reason: t("web.tree.fileNotFound"),
}));

export const Failed = openStory("打不开：写系统报的原文", () => ({
  kind: "refused",
  reason: "spawn gtk-launch ENOENT",
}));
