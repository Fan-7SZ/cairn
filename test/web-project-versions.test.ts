import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { t } from "../src/utils/i18n.ts";
import { type ListedVersion, VersionSection } from "../src/web/app/components/version-section.tsx";

// 项目页的版本: 每一行写什么, 已发布的收成一行

const open: ListedVersion = {
  id: "V3",
  number: null,
  type: "y",
  goal: "网页",
  state: "open",
  assignment: null,
  total: 12,
  ended: 5,
};
const released: ListedVersion = { ...open, id: "V1", number: "0.1.0", state: "released" };

function section(versions: ListedVersion[]): string {
  const props = { base: "/p1", versions, onNew: () => {} };
  return renderToStaticMarkup(
    createElement(MemoryRouter, null, createElement(VersionSection, props)),
  );
}

const textOf = (markup: string) => markup.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");
const title = t("web.tree.versions");
const add = t("web.sidebar.newVersion");

describe("VersionSection", () => {
  it("shows the type, the goal, the state and the progress, and links to the version", () => {
    const markup = section([open]);
    const progress = t("web.project.ended", { ended: 5, total: 12 });
    expect(textOf(markup)).toBe(
      `|${title}|1|${add}|V3|${t("version.type.y")}|网页|${t("web.badge.inProgress")}|${progress}|`,
    );
    expect(markup).toContain('href="/p1/versions/V3"');
  });

  it("shows who is checking it only when marked", () => {
    const badge = `|${t("common.assignee.subagent")}|`;
    expect(textOf(section([open]))).not.toContain(badge);
    const marked = { ...open, assignment: { assignee: "subagent", result: null } } as const;
    expect(textOf(section([marked]))).toContain(badge);
  });

  it("says when there is no goal and no card", () => {
    const text = textOf(section([{ ...open, goal: "", total: 0, ended: 0 }]));
    expect(text).toContain(`|${t("web.text.noGoal")}|`);
    expect(text).toContain(`|${t("web.project.noCards")}|`);
  });

  it("folds the released ones into one row, counting all in the title", () => {
    const text = textOf(section([open, released, { ...released, id: "V2" }]));
    expect(text).toContain(`|${title}|3|`);
    expect(text.endsWith(`|${t("web.badge.released")}|2|`)).toBe(true);
    expect(text).not.toContain("0.1.0");
  });

  it("says when none is in progress", () => {
    const none = t("web.project.noOpenVersions");
    expect(textOf(section([]))).toBe(`|${title}|${add}|${none}|`);
    expect(textOf(section([released]))).toContain(`|${none}|${t("web.badge.released")}|1|`);
  });
});
