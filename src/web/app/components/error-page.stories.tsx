import type { Meta, StoryObj } from "@storybook/react-vite";
import { t } from "#core/utils/i18n.ts";
import { showDisconnected } from "../connection.tsx";
import type { PageError } from "../page-error.ts";
import { Button } from "../ui/button.tsx";
import { Toaster } from "../ui/sonner.tsx";
import { StoryRouter } from "../ui/story.tsx";
import { ErrorPage } from "./error-page.tsx";

export default { title: "页面/错误页", parameters: { layout: "fullscreen" } } satisfies Meta;

/** 生成一种错误页的故事 */
function errorStory(name: string, error: () => PageError): StoryObj {
  return {
    name,
    render: () => (
      <StoryRouter>
        <ErrorPage error={error()} />
      </StoryRouter>
    ),
  };
}

export const PageNotFound = errorStory("页面不存在", () => ({ kind: "pageNotFound" }));

export const NotFound = errorStory("编号不存在", () => ({ kind: "notFound", id: "V5" }));

export const InvalidFile = errorStory("JSON 格式不对", () => ({
  kind: "invalidFile",
  file: "/Users/me/code/shop/.cairn/cards/C118/card.json",
  problems: [
    { field: "title", message: t("common.json.required") },
    {
      field: `acceptance ${t("common.json.item", { number: 2 })}`,
      message: t("common.json.empty"),
    },
  ],
}));

export const InvalidJson = errorStory("不是 JSON", () => ({
  kind: "invalidFile",
  file: "/Users/me/code/shop/.cairn/project.json",
  problems: [
    { message: t("common.json.invalidJson", { message: "Unexpected end of JSON input" }) },
  ],
}));

export const Unexpected = errorStory("其他意外", () => ({
  kind: "unexpected",
  message: "SqliteError: database disk image is malformed",
}));

export const ProjectNotFound = errorStory("项目不存在", () => ({ kind: "projectNotFound" }));

export const ProjectGone = errorStory("项目不存在，有原来的路径", () => ({
  kind: "projectNotFound",
  path: "/Users/me/code/shop",
}));

export const Disconnected: StoryObj = {
  name: "无法连接",
  parameters: { layout: "padded" },
  render: () => (
    <>
      <Toaster />
      <Button variant="outline" onClick={showDisconnected}>
        {t("web.error.disconnected")}
      </Button>
    </>
  ),
};
