import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t } from "../src/utils/i18n.ts";
import { checkConnection, checkConnectionQuietly } from "../src/web/app/connection.tsx";

// 连不上 cairn web 时什么时候出提示

const online = () => vi.stubGlobal("fetch", async () => new Response(null, { status: 204 }));
const offline = () =>
  vi.stubGlobal("fetch", async () => {
    throw new TypeError("Failed to fetch");
  });

const shown = () => toast.getToasts().map((each) => "title" in each && each.title);
const closeByHand = () => toast.dismiss(toast.getToasts()[0]?.id);

describe("disconnected toast", () => {
  const message = t("web.error.disconnected");

  // 上一条留下的断线状态连上一次就清掉
  beforeEach(async () => {
    // sonner 收起提示时要用, 只有浏览器有
    vi.stubGlobal("requestAnimationFrame", () => 0);
    vi.stubGlobal("cancelAnimationFrame", () => {});
    online();
    await checkConnection();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("stays until the connection is back", async () => {
    offline();
    expect(await checkConnectionQuietly()).toBe(false);
    expect(await checkConnectionQuietly()).toBe(false);
    expect(shown()).toEqual([message]);
    expect(toast.getToasts()[0]).toMatchObject({ duration: Number.POSITIVE_INFINITY });
    online();
    expect(await checkConnectionQuietly()).toBe(true);
    expect(shown()).toEqual([]);
  });

  it("quiet check: shows once per disconnection", async () => {
    offline();
    await checkConnectionQuietly();
    closeByHand();
    await checkConnectionQuietly();
    expect(shown()).toEqual([]);
    online();
    await checkConnectionQuietly();
    offline();
    await checkConnectionQuietly();
    expect(shown()).toEqual([message]);
  });

  it("quiet check: stays silent when a click has already shown it", async () => {
    offline();
    await checkConnection();
    closeByHand();
    await checkConnectionQuietly();
    expect(shown()).toEqual([]);
  });

  it("click: shows it again after it was closed", async () => {
    offline();
    await checkConnectionQuietly();
    closeByHand();
    expect(await checkConnection()).toBe(false);
    expect(shown()).toEqual([message]);
  });
});
