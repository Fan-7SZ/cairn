import { Box, Text, useFocusManager, useInput, useWindowSize } from "ink";
import { createElement as h, type ReactNode, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { SelectGroup, SelectItem } from "../src/cli/render/views/shared/select-group.tsx";
import { t } from "../src/utils/i18n.ts";
import { renderInk } from "./utils/ink.ts";

// 一组项之间有空行 (里面的 Box 给 gap): 空在哪、算不算进提示的数、光标范围不含项前面的空行、被压矮时照样量对
// Ink 的颜色由 chalk 按 FORCE_COLOR 判断, 要在 import ink 之前设 (照 shared-parts.test.ts)
vi.hoisted(() => {
  process.env.FORCE_COLOR = "1";
});

const dim = (s: string) => `\u001b[2m${s}\u001b[22m`;
const up = (n: number) => `  ${dim(`↑ ${t("common.scroll.more", { count: n })}`)}`;
const down = (n: number) => `  ${dim(`↓ ${t("common.scroll.more", { count: n })}`)}`;

const texts = (list: string[]) => list.map((s) => h(Text, null, s));

/** 外壳: 头、一组隔着空行的项、尾, 根 maxHeight 是终端行数; 每按一次键把焦点换到 cursors 的下一项 */
function Shell({ cursors, items, gap }: { cursors: number[]; items: ReactNode[]; gap: number }) {
  const { rows } = useWindowSize();
  const [step, setStep] = useState(0);
  const { focus } = useFocusManager();
  useInput(() => {
    setStep(step + 1);
    focus(String(cursors[step + 1]));
  });
  return h(
    Box,
    { flexDirection: "column", maxHeight: rows },
    h(Box, { flexShrink: 0 }, h(Text, null, "head")),
    h(
      SelectGroup,
      { defaultValue: String(cursors[0]) },
      h(
        Box,
        { flexDirection: "column", gap },
        items.map((item, i) => h(SelectItem, { key: String(i), value: String(i) }, item)),
      ),
    ),
    h(Box, { flexShrink: 0 }, h(Text, null, "foot")),
  );
}

/** 光标依次挪过 cursors, 返回最后一帧 */
async function walk(rows: number, cursors: number[], items: ReactNode[], gap: number) {
  const app = await renderInk(h(Shell, { cursors, items, gap }), { columns: 40, rows });
  for (const _ of cursors.slice(1)) await app.press("x");
  const out = app.frame();
  app.unmount();
  return out;
}

describe("SelectGroup with empty rows between the items", () => {
  it("leaves gap empty rows before every item but the first", async () => {
    expect(await walk(40, [0], texts(["a", "b", "c"]), 1)).toBe(
      ["head", "a", "", "b", "", "c", "foot"].join("\n"),
    );
    expect(await walk(40, [0], texts(["a", "b"]), 2)).toBe(
      ["head", "a", "", "", "b", "foot"].join("\n"),
    );
    expect(await walk(40, [0], texts(["a", "b"]), 0)).toBe(["head", "a", "b", "foot"].join("\n"));
  });

  it("scrolls by rows with the empty rows counted, the cursor range starting under them", async () => {
    // 5 项 9 行: a 在第 0 行, b、c、d、e 各占空行加一行 (第 1–2、3–4、5–6、7–8 行); 终端 6 行, 视口 4 行
    const items = texts(["a", "b", "c", "d", "e"]);
    // 光标先到 e, 再回到 c: c 刚好在顶边, 它上面的空行不露出来
    expect(await walk(6, [0, 4, 2], items, 1)).toBe(
      ["head", up(4), "c", "", down(3), "foot"].join("\n"),
    );
    // 再回到 d: d 那一项的第 0 行就是 d, 不是它上面的空行
    expect(await walk(6, [0, 4, 3], items, 1)).toBe(
      ["head", up(6), "d", "", "e", "foot"].join("\n"),
    );
  });

  it("measures items holding a Box at their full height while the list is squeezed", async () => {
    // b 是一个竖排 Box 里的两行: 3 项一共 1 + 3 + 2 = 6 行; 终端 4 行, 视口 2 行, 列表被压矮
    // 视口 2 行不画提示: 画 a 和它下面的空行
    const items = [
      h(Text, null, "a"),
      h(Box, { flexDirection: "column" }, h(Text, null, "b1\nb2")),
      h(Box, { flexDirection: "column" }, h(Text, null, "c")),
    ];
    expect(await walk(4, [0], items, 1)).toBe(["head", "a", "", "foot"].join("\n"));
    // 光标到 c: 滚到第 5、6 行, b 少量一行就滚不到 c
    expect(await walk(4, [0, 2], items, 1)).toBe(["head", "", "c", "foot"].join("\n"));
  });
});
