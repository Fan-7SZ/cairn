import { homedir } from "node:os";
import { Fragment, type ReactNode } from "react";
import {
  Links,
  type MiddlewareFunction,
  Outlet,
  Scripts,
  ScrollRestoration,
  useRouteError,
  useRouteLoaderData,
} from "react-router";
import { outputLanguage } from "#core/services/config.ts";
import { loadAppearance } from "#core/services/web.ts";
import { currentLanguage, initI18n } from "#core/utils/i18n.ts";
import { SYSTEM_SCRIPT, useAppearance } from "./appearance.ts";
import "./app.css";
import { AutoRefresh } from "./auto-refresh.tsx";
import { ErrorPage } from "./components/error-page.tsx";
import { logoIconUrl } from "./components/logo.tsx";
import { NavigationGuard } from "./connection.tsx";
import { withPageErrors } from "./load.server.ts";
import { pageErrorOf } from "./page-error.ts";
import { Toaster } from "./ui/sonner.tsx";

/** 每次请求按输出语言换译文; 开发模式不经过 server.ts, 所以放在这里 */
export const middleware: MiddlewareFunction[] = [
  () =>
    withPageErrors(() => {
      const language = outputLanguage(homedir());
      if (language !== currentLanguage()) initI18n(language);
    }),
];

/** 读出外观和输出语言 */
export function loader() {
  return withPageErrors(() => ({
    appearance: loadAppearance(homedir()),
    language: outputLanguage(homedir()),
  }));
}

/** 画出整个文档, 出错时也用它 */
export function Layout({ children }: { children: ReactNode }) {
  const settings = useRouteLoaderData<typeof loader>("root");
  const appearance = settings?.appearance ?? "system";
  const language = settings?.language ?? currentLanguage();
  // 要在画下面的内容之前换, 它们画的时候才取文字
  if (language !== currentLanguage()) initI18n(language);
  useAppearance(appearance);
  return (
    // 跟随系统的脚本先改了 class, 和服务端输出的不一样
    <html
      lang={language}
      className={appearance === "dark" ? "dark" : undefined}
      suppressHydrationWarning
    >
      <head>
        {appearance === "system" && <script>{SYSTEM_SCRIPT}</script>}
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="icon" type="image/svg+xml" href={logoIconUrl()} />
        <Links />
      </head>
      <body>
        {/* 换了语言就整个重新画, 已经画好的文字才会跟着换 */}
        <Fragment key={language}>
          {children}
          <NavigationGuard />
          <AutoRefresh />
          <Toaster />
        </Fragment>
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function Root() {
  return <Outlet />;
}

export function ErrorBoundary() {
  return <ErrorPage error={pageErrorOf(useRouteError())} />;
}
