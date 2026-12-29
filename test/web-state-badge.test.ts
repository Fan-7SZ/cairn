import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CARD_STATES } from "../src/domain/card.ts";
import { t } from "../src/utils/i18n.ts";
import {
  AssignmentBadge,
  CardStateBadge,
  HintedAssignmentBadge,
  HintedCardStateBadge,
  MarkBadge,
  TaskFlagBadge,
  TaskStateBadge,
  VersionStateBadge,
} from "../src/web/app/components/state-badge.tsx";
import { Badge, type BadgeVariant } from "../src/web/app/ui/badge.tsx";
import { Button, IconButton } from "../src/web/app/ui/button.tsx";

// 状态标签: 每个状态写什么字、画成哪种徽章; 按钮只收设计里有的搭配

/** 画成 HTML, 去掉里面的图标 */
function html(element: ReactElement): string {
  return renderToStaticMarkup(element).replace(/<svg.*?<\/svg>/g, "");
}

describe("state badges", () => {
  const cases: [text: string, variant: BadgeVariant, element: ReactElement][] = [
    ["Inbox", "secondary", CardStateBadge({ state: "inbox" })],
    ["In Pool", "secondary", CardStateBadge({ state: "pool" })],
    ["Ready", "secondary", CardStateBadge({ state: "ready" })],
    ["Todo", "secondary", TaskStateBadge({ state: "todo" })],
    ["Refining", "primary-soft", CardStateBadge({ state: "refining" })],
    ["Exploring", "primary-soft", CardStateBadge({ state: "exploring" })],
    ["Discussing", "primary-soft", CardStateBadge({ state: "discussing" })],
    ["Developing", "default", CardStateBadge({ state: "developing" })],
    ["Doing", "default", TaskStateBadge({ state: "doing" })],
    ["Verifying", "default", TaskStateBadge({ state: "verifying" })],
    ["In Progress", "default", VersionStateBadge({ state: "open" })],
    ["Validating", "warning", CardStateBadge({ state: "validating" })],
    ["Done", "success-soft", CardStateBadge({ state: "done" })],
    ["Verified", "success-soft", VersionStateBadge({ state: "verified" })],
    ["Dropped", "dropped", CardStateBadge({ state: "dropped" })],
    ["Delayed", "outline-muted", MarkBadge({ mark: "delayed" })],
    ["Delayed", "outline-muted", TaskFlagBadge({ flag: "delayed" })],
    ["Released", "outline-muted", VersionStateBadge({ state: "released" })],
    [
      "Checks Failed",
      "destructive-soft",
      AssignmentBadge({ assignment: { assignee: "user", result: "failed" } }),
    ],
    [
      "Needs Manual Action",
      "warning-soft",
      AssignmentBadge({ assignment: { assignee: "user", result: null } }),
    ],
    ["Needs Verification", "warning-soft", MarkBadge({ mark: "needsCheck" })],
    [
      "Checks Passed",
      "success-soft",
      AssignmentBadge({ assignment: { assignee: "user", result: "passed" } }),
    ],
    ["Not Checked", "outline-muted", MarkBadge({ mark: "unchecked" })],
    ["Ready to Validate", "primary-soft", MarkBadge({ mark: "canValidate" })],
    ["Ready to Release", "primary-soft", MarkBadge({ mark: "canRelease" })],
  ];

  it("covers the 25 kinds in the design without a hint", () => {
    expect(cases).toHaveLength(25);
  });

  it.each(cases)("draws %s as %s", (text, variant, element) => {
    expect(html(element)).toBe(html(Badge({ variant, children: text })));
  });

  it("draws a finished or dropped Task like a card", () => {
    expect(html(TaskStateBadge({ state: "done" }))).toBe(html(CardStateBadge({ state: "done" })));
    expect(html(TaskStateBadge({ state: "dropped" }))).toBe(
      html(CardStateBadge({ state: "dropped" })),
    );
  });

  it("draws Needs Review with a hint", () => {
    const badge = html(Badge({ variant: "warning-soft", children: "Needs Review" }));
    const review = html(TaskFlagBadge({ flag: "review" }));
    expect(review).toContain(badge);
    expect(review).toContain(`aria-description="${t("web.badge.reviewHint")}"`);
  });

  it("has a hint on the three states an agent works in, and only there", () => {
    const hinted = CARD_STATES.filter((state) =>
      html(HintedCardStateBadge({ state })).includes(
        `aria-description="${t("web.badge.inAgentHint")}"`,
      ),
    );
    expect(hinted).toEqual(["refining", "exploring", "discussing"]);
    expect(
      CARD_STATES.filter((state) => html(CardStateBadge({ state })).includes("aria-")),
    ).toEqual([]);
  });

  it("has a hint on what is left to do by hand, another one once the version is confirmed", () => {
    const byHand = { assignee: "user", result: null } as const;
    const badge = html(AssignmentBadge({ assignment: byHand }));
    const hinted = (verified?: boolean) =>
      html(HintedAssignmentBadge({ assignment: byHand, verified }));
    expect(hinted()).toContain(badge);
    expect(hinted()).toContain(`aria-description="${t("web.badge.manualHint")}"`);
    expect(hinted(true)).toContain(badge);
    expect(hinted(true)).toContain(`aria-description="${t("web.badge.manualVerifiedHint")}"`);
    for (const assignment of [
      { assignee: "user", result: "passed" },
      { assignee: "user", result: "failed" },
      { assignee: "agent", result: null },
      { assignee: "subagent", result: null },
    ] as const) {
      const plain = html(AssignmentBadge({ assignment }));
      expect(html(HintedAssignmentBadge({ assignment }))).toBe(plain);
      expect(html(HintedAssignmentBadge({ assignment, verified: true }))).toBe(plain);
    }
  });

  it("draws who is on it as a plain outline", () => {
    const agent = { assignee: "agent", result: null } as const;
    expect(html(AssignmentBadge({ assignment: agent }))).toBe(
      html(Badge({ variant: "outline", children: "Agent" })),
    );
  });

  it("puts a lock only in front of Released", () => {
    const locked = cases.filter(([, , element]) => renderToStaticMarkup(element).includes("<svg"));
    expect(locked.map(([text]) => text)).toEqual(["Released"]);
  });
});

describe("buttons", () => {
  it("do not compile a combination that is not in the design (checked by npx tsc -p test only)", () => {
    // @ts-expect-error 小按钮只有主按钮和描边两种
    Button({ variant: "destructive", size: "sm" });
    // @ts-expect-error 图标按钮要写名字
    IconButton({ variant: "ghost" });
    // @ts-expect-error 页面上不写 className
    Button({ className: "h-9" });
  });
});
