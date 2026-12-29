import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ListedCheckRecord } from "#core/services/check-records.ts";
import { Page, PageArticle, PageFrame, PageText } from "../ui/page.tsx";
import { StoryRouter } from "../ui/story.tsx";
import { CheckRecordHeader } from "./check-record-header.tsx";
import { Markdown } from "./markdown.tsx";

export default { title: "页面/核对记录的页头" } satisfies Meta;

/** 摆一份核对记录的页头 */
function headerStory(
  name: string,
  owner: "C118" | "V2",
  record: ListedCheckRecord,
  editable = false,
): StoryObj {
  const url = `/abcdef01/${owner === "V2" ? "versions" : "cards"}/${owner}`;
  return {
    name,
    render: () => (
      <StoryRouter>
        <CheckRecordHeader owner={{ url, name: owner }} record={record} editable={editable} />
      </StoryRouter>
    ),
  };
}

/** 造第几轮的核对记录 */
function round(number: number, date: string) {
  const file = `${date}-round-${number}.md`;
  return { file, path: `/shop/checks/${file}`, round: number, date };
}

export const Last = headerStory("最后一轮", "C118", round(2, "2026-12-23"), true);

export const Earlier = headerStory("以前的轮次，或已结束", "C118", round(1, "2026-12-22"));

export const OtherName = headerStory("文件名不合规则", "C118", {
  file: "随手记.md",
  path: "/shop/checks/随手记.md",
  name: "随手记.md",
});

export const LongName = headerStory("文件名很长", "C118", {
  file: "长.md",
  path: "/shop/checks/长.md",
  name: `${"一份名字特别长的核对记录，".repeat(8)}.md`,
});

export const Merged = headerStory("来自合并前的版本", "V2", {
  ...round(1, "2026-12-19"),
  from: "V5",
});

const TEXT = `# 第 2 轮（2026-12-23）

${"正文最宽到按钮的右边，再长就折行。".repeat(6)}

| 条目 | 结果 | 说明 |
| --- | --- | --- |
| 1 | 通过 | 测试全过 |
`;

export const WithText: StoryObj = {
  name: "下面接正文",
  parameters: { layout: "fullscreen" },
  render: () => {
    const url = "/abcdef01/cards/C118";
    const record = round(2, "2026-12-23");
    return (
      <StoryRouter>
        <PageFrame>
          <Page>
            <PageArticle>
              <CheckRecordHeader owner={{ url, name: "C118" }} record={record} editable />
              <PageText wide>
                <Markdown text={TEXT} path={record.path} owner={url} files={[]} />
              </PageText>
            </PageArticle>
          </Page>
        </PageFrame>
      </StoryRouter>
    );
  },
};
