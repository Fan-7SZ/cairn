import "./utils/dom.ts";
import { act, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addTemplateGate, listTemplateGates } from "../src/services/gate-template.ts";
import { t } from "../src/utils/i18n.ts";
import {
  closeWeb,
  disconnected,
  inSection,
  openWeb,
  rowsOf,
  seeToasts,
  toasts,
  type WebApp,
} from "./utils/web-app.tsx";
import { fakeWebProject, type WebProject, webUrl } from "./utils/web-project.ts";

// 用键盘拖动排序, 拿设置里的检查点模板来测: 放下才存, 取消、连不上时回到原来的顺序

let project: WebProject;

const section = () => t("web.settings.checkpointTemplate");
const names = () => listTemplateGates(project.ctx);

beforeEach(() => {
  project = fakeWebProject();
  for (const name of ["一", "二", "三"]) addTemplateGate(project.ctx, name);
});

afterEach(() => {
  closeWeb();
  project.cleanup();
});

/** jsdom 不排版: 让这一节的每一行高 40px, 从上往下排 */
function layOutRows() {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const row = this.closest("li");
    const index = row ? [...(row.parentElement?.children ?? [])].indexOf(row) : -1;
    return index < 0 ? new DOMRect(0, 0, 400, 800) : new DOMRect(0, index * 40, 400, 40);
  });
}

const handles = () =>
  inSection(section()).getAllByRole("button", { name: t("web.sortable.handle") });
/** 按一个键, 等拖动库跟上 */
async function press({ user }: WebApp, key: string) {
  await user.keyboard(key);
  await act(() => new Promise((done) => setTimeout(done, 100)));
}

async function pickUpFirst() {
  const app = await openWeb(webUrl("/settings"));
  layOutRows();
  act(() => handles()[0]?.focus());
  await press(app, "[Space]");
  await waitFor(() => expect(document.querySelector("[data-dnd-dragging]")).not.toBeNull());
  return app;
}

describe("sorting with the keyboard", () => {
  it("saves the new order when dropped, and not before", async () => {
    const app = await pickUpFirst();
    await press(app, "[ArrowDown]");
    await waitFor(() => expect(rowsOf(section())).toEqual(["二", "一", "三"]));
    // 移两格: 只移一格时, 从哪到哪写反了也看不出
    await press(app, "[ArrowDown]");
    await waitFor(() => expect(rowsOf(section())).toEqual(["二", "三", "一"]));
    expect(names()).toEqual(["一", "二", "三"]);
    await press(app, "[Space]");
    await waitFor(() => expect(names()).toEqual(["二", "三", "一"]));
    expect(rowsOf(section())).toEqual(["二", "三", "一"]);
    expect(toasts()).toEqual([]);
  });

  it("goes back to the old order when canceled", async () => {
    const app = await pickUpFirst();
    await press(app, "[ArrowDown]");
    await waitFor(() => expect(rowsOf(section())).toEqual(["二", "一", "三"]));
    await press(app, "[Escape]");
    await waitFor(() => expect(rowsOf(section())).toEqual(["一", "二", "三"]));
    expect(names()).toEqual(["一", "二", "三"]);
  });

  it("goes back to the old order when it cannot connect", async () => {
    const app = await pickUpFirst();
    await press(app, "[ArrowDown]");
    app.disconnect();
    await press(app, "[Space]");
    await seeToasts(disconnected());
    await waitFor(() => expect(rowsOf(section())).toEqual(["一", "二", "三"]));
    expect(names()).toEqual(["一", "二", "三"]);
  });

  it("does not take what was changed elsewhere until it is dropped", async () => {
    const app = await pickUpFirst();
    app.show();
    addTemplateGate(project.ctx, "四");
    await act(() => new Promise((done) => setTimeout(done, 600)));
    expect(rowsOf(section())).toEqual(["一", "二", "三"]);
    await press(app, "[Escape]");
    await waitFor(() => expect(rowsOf(section())).toEqual(["一", "二", "三", "四"]), {
      timeout: 4000,
    });
  });
});
