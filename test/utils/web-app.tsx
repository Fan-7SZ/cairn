import { cleanup, configure, render, screen, waitFor, within } from "@testing-library/react";
import { type UserEvent, userEvent } from "@testing-library/user-event";
import type { ComponentType, ReactNode } from "react";
import {
  createRoutesStub,
  createStaticHandler,
  isRouteErrorResponse,
  useFetchers,
  useLocation,
  useNavigate,
} from "react-router";
import { toast } from "sonner";
import { expect, vi } from "vitest";
import { t } from "../../src/utils/i18n.ts";
import routeConfig from "../../src/web/app/routes.ts";

// 在测试进程里打开整个网页, 能点能填: 路由、loader、action、页面都是真的, 读写临时目录里的项目, 只有网络是假的; 项目用 web-project.ts 搭
// 用它的测试文件第一行写 import "./utils/dom.ts"

type StubRoute = NonNullable<Parameters<typeof createRoutesStub>[0]>[number];
type RouteModule = {
  default?: ComponentType;
  ErrorBoundary?: ComponentType;
  loader?: StubRoute["loader"];
  action?: StubRoute["action"];
  shouldRevalidate?: StubRoute["shouldRevalidate"];
};
type RouteEntry = (typeof routeConfig)[number];

/** 取正文区、两栏里一样东西假装排在哪: 左右各 600 宽, 中间是 1 宽的线; 别的都在 (0, 0), 没有大小 */
function columnRect(element: Element): DOMRect {
  if (element.localName === "main") return new DOMRect(0, 0, 1201, 800);
  if (element.hasAttribute("data-separator")) return new DOMRect(600, 0, 1, 800);
  if (!element.hasAttribute("data-panel")) return new DOMRect();
  return new DOMRect(element.previousElementSibling ? 601 : 0, 0, 600, 800);
}

// 假装两栏排好了: jsdom 不排版, 样样都在 (0, 0), 点哪里都会被当成点中间的线; 要别的位置的测试自己再换掉
Element.prototype.getBoundingClientRect = function () {
  return columnRect(this);
};
Object.defineProperties(HTMLElement.prototype, {
  offsetLeft: {
    configurable: true,
    get: function (this: Element) {
      return columnRect(this).x;
    },
  },
  offsetWidth: {
    configurable: true,
    get: function (this: Element) {
      return columnRect(this).width;
    },
  },
});

// 连不连得上 cairn web, 一次只开一个网页
let connected = true;

/** 连不上时照浏览器的样子抛错 */
function requireConnected() {
  if (!connected) throw new TypeError("Failed to fetch");
}

// 全部测试一起跑时机器很忙, 默认的 1 秒不够; 要看多快的地方自己给 timeout
configure({ asyncUtilTimeout: 5000 });

/** 等 React 把手上的画完: 它画一页要分好几轮, 按轮数等, 机器忙的时候也够 */
async function drawn() {
  for (let turn = 0; turn < 50; turn++) await new Promise((done) => setImmediate(done));
}

/** 让 loader、action 像真的走网络那样晚一点才返回, 断线时取不到: 太快时 React 不画「正在取」那一步, 收起错误页、写没执行的原因都靠它 */
function overNetwork(run: StubRoute["loader"]): StubRoute["loader"] {
  if (typeof run !== "function") return run;
  return async (args) => {
    await drawn();
    requireConnected();
    return run(args);
  };
}

/** 按 routes.ts 读出一条路由和它下面的 */
async function stubOf({ id, path, index, file, children }: RouteEntry): Promise<StubRoute> {
  const module: RouteModule = await import(
    new URL(`../../src/web/app/${file}`, import.meta.url).href
  );
  const { default: Component, ErrorBoundary, loader, action, shouldRevalidate } = module;
  const route = {
    id: id ?? file,
    path,
    Component,
    ErrorBoundary,
    loader: overNetwork(loader),
    action: overNetwork(action),
    shouldRevalidate,
  };
  return (
    index
      ? { ...route, index: true }
      : { ...route, children: children && (await Promise.all(children.map(stubOf))) }
  ) as StubRoute;
}

/** 描述页面现在在哪, 有没有提交还没收尾, 和不点链接直接换地址的办法 */
type Place = { url: string; submitting: boolean; goTo: (url: string | number) => void };

/** 读出 root.tsx, 照 React Router 的做法把整个文档包在它的 Layout 里 */
async function rootOf(place: Place, children: StubRoute[]): Promise<StubRoute> {
  const root = await import("../../src/web/app/root.tsx");
  const Layout = root.Layout as ComponentType<{ children: ReactNode }>;
  const Watch = () => {
    const { pathname, search, hash } = useLocation();
    const navigate = useNavigate();
    place.url = pathname + search + hash;
    // 提交完重新取的数据画出来以后才算完
    place.submitting = useFetchers().some(({ state }) => state !== "idle");
    place.goTo = (url) => (typeof url === "number" ? navigate(url) : navigate(url));
    return null;
  };
  return {
    id: "root",
    loader: overNetwork(root.loader as StubRoute["loader"]),
    Component: () => (
      <Layout>
        <root.default />
        <Watch />
      </Layout>
    ),
    ErrorBoundary: () => (
      <Layout>
        <root.ErrorBoundary />
        <Watch />
      </Layout>
    ),
    HydrateFallback: () => null,
    children,
  };
}

/** 补上 jsdom 没有的几样, 页面和组件库要用 */
function fillBrowser() {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((media: string) => Object.assign(new EventTarget(), { media, matches: false })),
  );
  const Observer = class {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  };
  vi.stubGlobal("ResizeObserver", Observer);
  vi.stubGlobal("IntersectionObserver", Observer);
  window.scrollTo = () => {};
  Element.prototype.scrollIntoView = () => {};
  Element.prototype.getAnimations = () => [];
  document.getAnimations = () => [];
  // 动画一开始就算播完
  Element.prototype.animate = () => ({ finished: Promise.resolve() }) as unknown as Animation;
}

/** 描述换掉的一个地址: 收到请求返回什么, 用在要弹系统窗口、要答得慢的地方 */
export type Answer = (request: Request) => unknown | Promise<unknown>;

/** 描述打开的网页 */
export type WebApp = {
  user: UserEvent;
  /** 现在的地址, 带查询参数 */
  url: () => string;
  /** 有没有提交还没收尾, 从点下去查完连接算起, 到页面换成最新的为止 */
  submitting: () => boolean;
  /** 不点链接, 直接换到一个地址; 给数字是后退、前进几步 */
  goTo: (url: string | number) => void;
  /** 停掉 cairn web, 之后的请求都连不上 */
  disconnect: () => void;
  connect: () => void;
  /** 把一个走 fetch 的地址换成自己的回答, 用在要弹系统窗口、要答得慢的地方 */
  answer: (path: string, answer: Answer) => void;
  /** 让标签页看得见, 页面马上取一次最新的, 之后每 2 秒一次; 刚打开时是看不见的 */
  show: () => void;
  /** 让标签页看不见, 不再定时取 */
  hide: () => void;
};

// 路由替身里没有打包出来的脚本和样式, root.tsx 画它们时 React 会各警告一次, 和要测的无关
const EXPECTED_WARNINGS = [
  "Encountered a script tag while rendering React component",
  'An empty string ("") was passed to the %s attribute',
];

/** 不打那两种一定会有的警告, 其他的照旧 */
function skipExpectedWarnings() {
  const { error } = console;
  vi.spyOn(console, "error").mockImplementation((...args) => {
    if (!EXPECTED_WARNINGS.some((text) => String(args[0]).startsWith(text))) error(...args);
  });
}

const ORIGIN = "http://127.0.0.1:7200";

/** 打开网页停在 url, 等到画出来; 一开始标签页看不见, 不会自己取最新的 */
export async function openWeb(url: string): Promise<WebApp> {
  fillBrowser();
  skipExpectedWarnings();
  const place: Place = { url, submitting: false, goTo: () => {} };
  const routes = [await rootOf(place, await Promise.all(routeConfig.map(stubOf)))];
  const { queryRoute } = createStaticHandler(routes as Parameters<typeof createStaticHandler>[0]);
  const answers = new Map<string, Answer>([["/ping", () => new Response(null, { status: 204 })]]);
  connected = true;
  const asResponse = (value: unknown) => (value instanceof Response ? value : Response.json(value));
  vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
    requireConnected();
    const request = new Request(new URL(input, ORIGIN), init);
    const { pathname } = new URL(request.url);
    const answer = answers.get(pathname);
    if (answer) return asResponse(await answer(request));
    try {
      return asResponse(await queryRoute(request));
    } catch (error) {
      // loader 抛出的 Response 就是服务端回的
      if (error instanceof Response) return error;
      if (isRouteErrorResponse(error)) return Response.json(error.data, { status: error.status });
      throw error;
    }
  });
  const setVisibility = (state: DocumentVisibilityState) => {
    Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  };
  setVisibility("hidden");
  const App = createRoutesStub(routes);
  render(<App initialEntries={[url]} />, { container: document, baseElement: document });
  await waitFor(() => {
    if (!document.querySelector("main")) throw new Error("the page is still blank");
  });
  await drawn();
  return {
    user: userEvent.setup({ document }),
    url: () => place.url,
    submitting: () => place.submitting,
    goTo: (next) => place.goTo(next),
    disconnect: () => {
      connected = false;
    },
    connect: () => {
      connected = true;
    },
    answer: (path, answer) => answers.set(path, answer),
    show: () => setVisibility("visible"),
    hide: () => setVisibility("hidden"),
  };
}

/** 关掉网页, 收起所有提示, 还原换掉的全局变量 */
export function closeWeb(): void {
  cleanup();
  toast.dismiss();
  sessionStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
}

/** 描述页面右下角的一条提示, 右边有按钮时带 action */
export type ShownToast = { title: string; text?: string; action?: string };

/** 列出现在的提示, 最新的在前; 正在收起的也算, 收完才没有 */
export function toasts(): ShownToast[] {
  const items = document.querySelectorAll("[data-sonner-toast]");
  return [...items].map((item) => {
    const textOf = (part: string) => item.querySelector(`[data-${part}]`)?.textContent;
    const text = textOf("description");
    const action = textOf("action");
    return { title: textOf("title") ?? "", ...(text && { text }), ...(action && { action }) };
  });
}

/** 命令写成代码的那句话, 页面上看不到反引号 */
export const plain = (text: string) => text.replaceAll("`", "");

/** 「操作未执行」那一条 */
export const notDone = (reason: string): ShownToast => ({
  title: t("web.toast.notDone"),
  text: reason,
});

/** 连不上 cairn web 那一条 */
export const disconnected = (): ShownToast => ({
  title: t("web.error.disconnected"),
  text: plain(t("web.error.reconnect")),
});

/** 推进状态以后的横幅, from、to 是状态的显示名, command 是接着在 agent 里跑什么 */
export const banner = (id: string, from: string, to: string, command: string): ShownToast => ({
  title: t("web.toast.moved", { id, from, to }),
  text: plain(t("web.toast.next", { command })),
});

/** 能不填的字段, 按名字找时用; 算名字时每一段前后的空格会去掉 */
export const optional = (name: string) => `${name}${t("web.field.optional").trim()}`;

/** 点页头上的一步, 不是按钮的到 ⋯ 菜单里点 */
export async function clickStep({ user }: WebApp, name: string): Promise<void> {
  const button = screen.queryByRole("button", { name });
  if (button) return user.click(button);
  await user.click(screen.getByRole("button", { name: t("web.list.more") }));
  await user.click(await screen.findByRole("menuitem", { name }));
}

/** 页面上标题是这个的一节, 在里面找 */
export const inSection = (title: string) =>
  within(screen.getByRole("heading", { name: title }).closest("section") as HTMLElement);

/** 一节里列出的每一行 */
export const rowsOf = (title: string) =>
  inSection(title)
    .getAllByRole("listitem")
    .map((item) => item.textContent);

/** 等到提示正好是这几条 */
export const seeToasts = (...expected: ShownToast[]) =>
  waitFor(() => expect(toasts()).toEqual(expected));

/** 等页面换成提交以后的最新数据; 先等到写进去了再调, 刚点下去时还没开始提交 */
export const seeLatest = (app: WebApp) => waitFor(() => expect(app.submitting()).toBe(false));

/** 等到弹框关掉 */
export const seeNoDialog = () => waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
