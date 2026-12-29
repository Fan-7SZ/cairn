import type { Server } from "node:http";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { createRequestHandler, type ServerBuild } from "react-router";

// 网页的服务: 查主机名和来源, 返回静态文件, 其余交给 React Router

const ADDRESS = "127.0.0.1";
const FIRST_PORT = 7200;

/** 判断请求头里的主机名是不是本机 */
function isLocalHost(host: string | undefined): boolean {
  const { hostname } = new URL(`http://${host}`);
  return ["localhost", "127.0.0.1", "[::1]"].includes(hostname);
}

/** 判断请求是不是从别的网站发来的 */
function isCrossSite(request: Request): boolean {
  const origin = request.headers.get("origin");
  return origin !== null && origin !== new URL(request.url).origin;
}

/** 搭出处理请求的应用, build 是 React Router 的服务端构建, clientDir 放浏览器用的文件 */
export function createApp(build: ServerBuild, clientDir: string): Hono {
  const app = new Hono();
  const handle = createRequestHandler(build, "production");
  // 别的网站能把自己的域名解析到本机, 来源检查认不出来, 靠主机名挡
  app.use(async (c, next) => {
    if (!isLocalHost(c.req.header("host"))) return c.text("Forbidden", 403);
    await next();
  });
  // React Router 只给有画面的路由查来源, 只有 action 的不查
  app.use(async (c, next) => {
    if (c.req.method !== "GET" && isCrossSite(c.req.raw)) return c.text("Bad Request", 400);
    await next();
  });
  app.get("/ping", (c) => c.body(null, 204));
  app.use("/assets/*", serveStatic({ root: clientDir }));
  app.all("*", (c) => handle(c.req.raw));
  return app;
}

/** 在一个端口上开始监听, 开不了就抛错 */
function listenOn(app: Hono, port: number): Promise<Server> {
  return new Promise((resolve, reject) => {
    const server = serve({ fetch: app.fetch, hostname: ADDRESS, port }, () =>
      resolve(server),
    ) as Server;
    server.once("error", reject);
  });
}

/** 从 port 开始监听, 被占了就试下一个 */
export async function listen(app: Hono, port: number): Promise<{ server: Server; url: string }> {
  try {
    return { server: await listenOn(app, port), url: `http://${ADDRESS}:${port}` };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EADDRINUSE") throw error;
    return listen(app, port + 1);
  }
}

/** 启动网页, 返回网址 */
export async function startWeb(): Promise<string> {
  const build: ServerBuild = await import(new URL("./build/server/index.js", import.meta.url).href);
  const app = createApp(build, fileURLToPath(new URL("./build/client", import.meta.url)));
  return (await listen(app, FIRST_PORT)).url;
}
