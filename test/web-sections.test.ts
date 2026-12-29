import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { t } from "../src/utils/i18n.ts";
import { ItemSection, MaterialSection } from "../src/web/app/components/content-sections.tsx";
import { HistorySection } from "../src/web/app/components/history-section.tsx";
import { EditableDescription, EditableTitle } from "../src/web/app/components/inline-edit.tsx";
import type { DialogControl } from "../src/web/app/submit.ts";
import { ListGroup } from "../src/web/app/ui/list.tsx";

// 一整节内容和原地改的文字: 列几条, 能做什么, 正在改时是什么样

const OWNER = "/p1/cards/C1";
const noop = () => {};
const closed: DialogControl = {
  open: false,
  onOpenChange: noop,
  changed: false,
  refused: undefined,
  done: false,
};
const submission = { control: closed, onSubmit: noop };
const addOnly = {
  onChooseFile: async () => ({ kind: "canceled" }) as const,
  add: submission,
};
const all = { ...addOnly, change: { edit: submission, remove: submission, onMove: noop } };

function html(element: ReactElement): string {
  return renderToStaticMarkup(createElement(MemoryRouter, null, element));
}

/** 去掉标签, 只留文字 */
function textOf(markup: string): string {
  return markup.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");
}

function rows(markup: string): string[] {
  return (markup.match(/<li.*?<\/li>/g) ?? []).map(textOf);
}

const count = (markup: string, label: string) => markup.split(`aria-label="${label}"`).length - 1;

const files = (length: number) =>
  Array.from({ length }, (_, index) => ({ source: `/docs/${index + 1}.md`, missing: false }));

const SHOW_ALL = `|${t("web.tree.showAll")}|`;

describe("MaterialSection", () => {
  const section = (length: number, props: object = {}) =>
    html(createElement(MaterialSection, { owner: OWNER, materials: files(length), ...props }));

  it("lists up to seven materials and folds the rest", () => {
    expect(rows(section(7))).toEqual([1, 2, 3, 4, 5, 6, 7].map((no) => `|${no}.md|`));
    const folded = rows(section(8, { edit: all }));
    expect(folded).toHaveLength(8);
    expect(folded.slice(-2)).toEqual(["|7.md|", SHOW_ALL]);
  });

  it("lists up to five product documents and folds the rest", () => {
    const docs = { kind: "productDocs", edit: addOnly };
    expect(rows(section(5, docs))).toHaveLength(5);
    expect(rows(section(6, docs)).slice(-2)).toEqual(["|5.md|", SHOW_ALL]);
    expect(textOf(section(5, docs))).toContain(`|${t("web.dialog.productDoc.add")}|`);
  });

  it("offers everything, only adding, or nothing", () => {
    const offered = (edit?: object) => {
      const markup = section(2, { edit });
      return {
        add: textOf(markup).includes(`|${t("web.dialog.add")}|`),
        handles: count(markup, t("web.sortable.handle")),
        menus: count(markup, t("web.list.more")),
      };
    };
    expect(offered(all)).toEqual({ add: true, handles: 2, menus: 2 });
    expect(offered(addOnly)).toEqual({ add: true, handles: 0, menus: 0 });
    expect(offered()).toEqual({ add: false, handles: 0, menus: 0 });
  });

  it("leaves out the count when there is nothing", () => {
    expect(textOf(section(2))).toMatch(`|${t("web.tree.materials")}|2|`);
    expect(textOf(section(0))).toBe(`|${t("web.tree.materials")}|${t("web.list.none")}|`);
  });
});

describe("ItemSection", () => {
  it("lists every item", () => {
    const items = Array.from({ length: 12 }, (_, index) => `item ${index + 1}`);
    const markup = html(
      createElement(ItemSection, { kind: "acceptance", owner: OWNER, files: [], items }),
    );
    expect(textOf(markup)).toMatch(`|${t("web.section.acceptance")}|12|`);
    expect(rows(markup)).toHaveLength(12);
    expect(rows(markup).at(-1)).toBe("|12|item 12|");
  });
});

describe("HistorySection", () => {
  const history = (length: number) =>
    rows(
      html(
        createElement(HistorySection, {
          kind: "card",
          rows: Array.from({ length }, (_, index) => ({
            id: index + 1,
            from_state: null,
            to_state: "pool",
            message: `reason ${index + 1}`,
            at: "2026-12-01T09:30:00",
          })),
        }),
      ),
    ).map((row) => row.split("|").at(-2));

  it("puts the latest first and folds what is beyond three", () => {
    expect(history(3)).toEqual(["reason 3", "reason 2", "reason 1"]);
    expect(history(4)).toEqual(["reason 4", "reason 3", "reason 2", t("web.tree.showAll")]);
  });
});

describe("ListGroup", () => {
  const group = (defaultOpen: boolean) =>
    html(
      // biome-ignore lint/correctness/noChildrenProp: 类型要求 children 写在属性里
      createElement(ListGroup, { name: "E1", detail: 2, end: "end", defaultOpen, children: "row" }),
    );

  it("shows its rows only when open", () => {
    expect(textOf(group(true))).toBe("|E1|2|end|row");
    expect(textOf(group(false))).toBe("|E1|2|end|");
  });

  it("follows the given open instead of its own", () => {
    const given = (open: boolean) =>
      html(
        // biome-ignore lint/correctness/noChildrenProp: 类型要求 children 写在属性里
        createElement(ListGroup, { name: "E1", defaultOpen: !open, open, children: "row" }),
      );
    expect(textOf(given(true))).toBe("|E1|row");
    expect(textOf(given(false))).toBe("|E1|");
  });
});

describe("editing in place", () => {
  const title = (control?: DialogControl) =>
    html(
      createElement(EditableTitle, {
        kind: "title",
        value: "old",
        edit: control && { control, onSave: noop },
      }),
    );
  const opened: DialogControl = { ...closed, open: true };

  it("can be clicked only when it can be changed", () => {
    expect(title(closed)).toContain('role="button"');
    expect(title()).not.toContain('role="button"');
    expect(textOf(title())).toBe("|old|");
  });

  it("becomes an input with the old text, cancel and save", () => {
    const markup = title(opened);
    expect(markup).toContain(`aria-label="${t("web.text.title")}"`);
    expect(textOf(markup)).toBe(`|old|${t("web.dialog.cancel")}|${t("web.dialog.save")}|`);
  });

  it("says why it was not saved between the input and the buttons", () => {
    const end = `|${t("web.dialog.cancel")}|${t("web.dialog.save")}|`;
    expect(textOf(title({ ...opened, changed: true }))).toBe(
      `|old|${t("web.text.overwrite")}${end}`,
    );
    expect(textOf(title({ ...opened, refused: "not now" }))).toBe(`|old|not now${end}`);
  });

  it("cannot save an empty title, but can save an empty description", () => {
    const edit = { control: opened, onSave: noop };
    const isDisabled = (markup: string) => /<button[^>]* disabled=""/.test(markup);
    expect(
      isDisabled(html(createElement(EditableTitle, { kind: "projectName", value: " ", edit }))),
    ).toBe(true);
    expect(
      isDisabled(html(createElement(EditableDescription, { kind: "goal", value: "", edit }))),
    ).toBe(false);
  });

  it("says so when the description or the goal is empty", () => {
    const text = (kind: "description" | "goal") =>
      textOf(html(createElement(EditableDescription, { kind, value: "" })));
    expect(text("description")).toBe(`|${t("web.text.noDescription")}|`);
    expect(text("goal")).toBe(`|${t("web.text.noGoal")}|`);
  });
});
