import { Outlet, useOutletContext, useRouteError } from "react-router";
import { ErrorPage } from "../components/error-page.tsx";
import { pageErrorOf } from "../page-error.ts";

// 侧栏右边的内容, 出错时只换掉这一块

export default function ProjectContent() {
  return <Outlet context={useOutletContext()} />;
}

export function ErrorBoundary() {
  return <ErrorPage error={pageErrorOf(useRouteError())} />;
}
