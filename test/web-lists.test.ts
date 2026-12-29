import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { t } from "../src/utils/i18n.ts";
import { CheckRecordItem } from "../src/web/app/components/check-record-item.tsx";
import { HistoryItem } from "../src/web/app/components/history-item.tsx";
import { type ListedMaterial, MaterialList } from "../src/web/app/components/material-list.tsx";
import { NumberedList } from "../src/web/app/components/numbered-list.tsx";
import { CardItem, TaskItem } from "../src/web/app/components/work-item.tsx";
import { SortableList } from "../src/web/app/ui/sortable.tsx";

// 列表里的一行一行: 写什么字, 点了去哪, 能不能改

const OWNER = "/p1/cards/C1";
const noop = () => {};
const actions = { onMove: noop, onEdit: noop, onDelete: noop };

function html(element: ReactElement): string {
  return renderToStaticMarkup(createElement(MemoryRouter, null, element));
}

/** 去掉标签, 只留文字 */
function textOf(markup: string): string {
  return markup.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");
}

function rows(markup: string): string[] {
  return markup.match(/<li.*?<\/li>/g) ?? [];
}

/** 取每一行的图标、链接 */
function linksOf(markup: string) {
  return rows(markup).map((row) => ({
    icon: /lucide-([a-z-]+)/.exec(row)?.[1],
    href: /href="([^"]*)"/.exec(row)?.[1],
    newTab: row.includes('target="_blank"'),
  }));
}

describe("MaterialList", () => {
  const materials: ListedMaterial[] = [
    { source: "/docs/讨论.md", tag: "设计", description: "怎么定的", missing: false },
    { source: "/docs/a.PNG", missing: false },
    { source: "/docs/run.sh", missing: false },
    { source: "/docs/gone.md", missing: true },
    { source: "https://www.figma.com/x", description: "设计稿", missing: false },
  ];

  it("shows an icon by type and opens files on the document page, links in a new tab", () => {
    const doc = (path: string) => `${OWNER}/doc?${new URLSearchParams({ path })}`;
    expect(linksOf(html(MaterialList({ owner: OWNER, materials })))).toEqual([
      { icon: "file-text", href: doc("/docs/讨论.md"), newTab: false },
      { icon: "image", href: doc("/docs/a.PNG"), newTab: false },
      { icon: "file", href: doc("/docs/run.sh"), newTab: false },
      { icon: "file-x", href: doc("/docs/gone.md"), newTab: false },
      { icon: "link", href: "https://www.figma.com/x", newTab: true },
    ]);
  });

  it("writes the tag, the name and the description, and grays out a missing file", () => {
    const [first = "", , , missing = "", link = ""] = rows(
      html(MaterialList({ owner: OWNER, materials })),
    );
    expect(textOf(first)).toBe("|设计|讨论.md|怎么定的|");
    expect(textOf(link)).toBe("|figma.com|设计稿|");
    const name = (row: string) => /<span class="([^"]*)">[^<]*\.md</.exec(row)?.[1];
    expect(name(first)).toBe("text-sm font-medium");
    expect(name(missing)).toBe("text-sm font-medium text-muted-foreground");
  });

  it("has a drag handle and a menu on each row only when it can be changed", () => {
    const labels = (markup: string) =>
      rows(markup).map((row) => [...row.matchAll(/aria-label="([^"]*)"/g)].map((m) => m[1]));
    const list = { owner: OWNER, materials: materials.slice(0, 2) };
    expect(labels(html(MaterialList(list)))).toEqual([[], []]);
    expect(labels(html(MaterialList({ ...list, actions })))).toEqual([
      [t("web.sortable.handle"), t("web.list.more")],
      [t("web.sortable.handle"), t("web.list.more")],
    ]);
  });

  it("says so when there is nothing", () => {
    expect(textOf(html(MaterialList({ owner: OWNER, materials: [], actions })))).toBe(
      `|${t("web.list.none")}|`,
    );
  });
});

describe("NumberedList", () => {
  it("numbers the items, writes the file name of a file that exists and the whole URL", () => {
    const items = ["对照 /docs/组件树.md 核对", { tag: "手测", text: "看 https://a.com/x" }];
    const markup = html(NumberedList({ owner: OWNER, files: ["/docs/组件树.md"], items }));
    expect(rows(markup).map(textOf)).toEqual([
      "|1|对照 |组件树.md| 核对|",
      "|2|手测|看 |https://a.com/x|",
    ]);
    expect(linksOf(markup)).toEqual([
      {
        icon: undefined,
        href: `${OWNER}/doc?${new URLSearchParams({ path: "/docs/组件树.md" })}`,
        newTab: false,
      },
      { icon: undefined, href: "https://a.com/x", newTab: true },
    ]);
  });

  it("writes a path as it is, without a link, when there is no such file", () => {
    const items = ["打开 /posts/1 返回 404", "对照 /docs/组件树.md「第 2 节」和 /docs/没有.md。"];
    const markup = html(NumberedList({ owner: OWNER, files: ["/docs/组件树.md"], items }));
    expect(rows(markup).map(textOf)).toEqual([
      "|1|打开 /posts/1 返回 404|",
      "|2|对照 |组件树.md|「第 2 节」和 /docs/没有.md。|",
    ]);
    expect(markup.match(/<a /g)).toHaveLength(1);
  });
});

describe("SortableList", () => {
  it("gives equal items different ids, and the others an id that does not depend on the place", () => {
    const idsOf = (items: string[]) => {
      const ids: string[] = [];
      html(
        createElement(SortableList<string>, {
          items,
          onMove: noop,
          // biome-ignore lint/correctness/noChildrenProp: 类型要求 children 写在属性里
          children: (_, { id }) => {
            ids.push(id);
            return null;
          },
        }),
      );
      return ids;
    };
    const [a, b, again] = idsOf(["a", "b", "a"]);
    expect(new Set([a, b, again]).size).toBe(3);
    expect(idsOf(["b", "a", "a"])).toEqual([b, a, again]);
  });
});

describe("rows of cards, tasks, history and check records", () => {
  it("writes the id, title, parent, assignee and state of a card or a task", () => {
    const task = TaskItem({
      to: "/p1/tasks/T1",
      id: "T1",
      title: "写测试",
      parent: "C9",
      assignment: { assignee: "subagent", result: null },
      state: "doing",
    });
    expect(textOf(html(task))).toBe("|T1|写测试|C9|Subagent|Doing|");
    const card = CardItem({ to: "/p1/cards/C1", id: "C1", title: "看板", state: "done" });
    expect(textOf(html(card))).toBe("|C1|看板|Done|");
  });

  it("writes the flag of a task before its state", () => {
    const task = { to: "/p1/tasks/T1", id: "T1", title: "写测试", state: "todo" } as const;
    expect(textOf(html(TaskItem({ ...task, flag: "review" })))).toBe(
      "|T1|写测试|Needs Review|Todo|",
    );
    expect(textOf(html(TaskItem({ ...task, flag: "delayed" })))).toBe("|T1|写测试|Delayed|Todo|");
  });

  it("writes the local time, the change and the reason of a history row", () => {
    const at = new Date(2026, 11, 8, 4, 21).toISOString();
    const row = { from_state: "todo", to_state: "doing", message: null, at };
    expect(textOf(html(createElement(HistoryItem, { kind: "task", row })))).toBe(
      "|12-08 04:21|Todo → Doing|",
    );
    const first = { from_state: null, to_state: "inbox", message: "原因", at };
    expect(textOf(html(createElement(HistoryItem, { kind: "card", row: first })))).toBe(
      "|12-08 04:21|Inbox|原因|",
    );
  });

  it("writes the round and the date of a check record, or its file name", () => {
    const to = "/p1/versions/V2/checks/x";
    const round = CheckRecordItem({ to, round: 2, date: "2026-12-22", from: "V5" });
    expect(textOf(html(round))).toBe(
      `|${t("web.list.round", { round: 2 })}|${t("web.list.from", { version: "V5" })}|12-22|`,
    );
    expect(textOf(html(CheckRecordItem({ to, name: "手写.md" })))).toBe("|手写.md|");
  });
});
