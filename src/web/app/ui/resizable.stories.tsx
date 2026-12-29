import type { Meta, StoryObj } from "@storybook/react-vite";
import { action } from "storybook/actions";
import { PageColumns, PageDetail, PageList } from "./page.tsx";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "./resizable.tsx";
import { Focused, Hovered } from "./story.tsx";
import { Body } from "./text.tsx";

export default {
  title: "页面/能拖的分隔线",
  parameters: { layout: "fullscreen" },
} satisfies Meta;

function Columns({ detailWidth }: { detailWidth: number }) {
  return (
    <PageColumns detailWidth={detailWidth} onDetailWidthChange={action("onDetailWidthChange")}>
      <PageList>
        <Body>左边</Body>
      </PageList>
      <PageDetail current="C12">
        <Body>右边</Body>
      </PageDetail>
    </PageColumns>
  );
}

export const Half: StoryObj = {
  name: "对半分，能拖，双击恢复",
  render: () => <Columns detailWidth={50} />,
};

export const Remembered: StoryObj = {
  name: "右边占 35%，双击回到对半分",
  render: () => <Columns detailWidth={35} />,
};

export const Hover: StoryObj = {
  name: "鼠标停上去",
  render: () => (
    <Hovered>
      <Columns detailWidth={50} />
    </Hovered>
  ),
};

export const Focus: StoryObj = {
  name: "键盘移到",
  render: () => (
    <Focused>
      <Columns detailWidth={50} />
    </Focused>
  ),
};

export const WithHandle: StoryObj = {
  name: "带把手",
  render: () => (
    <div className="h-dvh">
      <ResizablePanelGroup>
        <ResizablePanel>
          <Body>左边</Body>
        </ResizablePanel>
        <ResizableHandle withHandle />
        <ResizablePanel>
          <Body>右边</Body>
        </ResizablePanel>
      </ResizablePanelGroup>
    </div>
  ),
};
