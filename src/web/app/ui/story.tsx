import { type ReactNode, useState } from "react";
import { type ActionFunction, createMemoryRouter, RouterProvider } from "react-router";
import { Caption } from "./text.tsx";

// Storybook 里摆组件用的零件, 页面不用

/** 画一行: 上面写是哪一种, 下面把各种状态横着排 */
export function StoryRow({ name, children }: { name?: string; children: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-2">
      {name && <Caption tone="muted">{name}</Caption>}
      <div className="flex flex-wrap items-start gap-4">{children}</div>
    </div>
  );
}

/** 让里面的组件一直是鼠标停上去的样子 */
export function Hovered({ children }: { children: ReactNode }) {
  return <div className="pseudo-hover-all">{children}</div>;
}

/** 让里面的组件一直是有焦点的样子 */
export function Focused({ children }: { children: ReactNode }) {
  return <div className="pseudo-focus-all pseudo-focus-visible-all">{children}</div>;
}

/** 摆进窄的一栏, 和弹框里的字段一样宽 */
export function StoryColumn({ children }: { children: ReactNode }) {
  return <div className="w-80">{children}</div>;
}

/** 按弹框里内容的宽度摆 */
export function StoryDialogWidth({ children }: { children: ReactNode }) {
  return <div className="w-88">{children}</div>;
}

/** 摆进几像素宽的一栏, 上面写是多宽 */
export function StoryWidth({ width, children }: { width: number; children: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-2" style={{ width }}>
      <Caption tone="muted">{width}</Caption>
      {children}
    </div>
  );
}

/** 把里面的图形定成几像素高, 宽度按比例 */
export function StoryHeight({ height, children }: { height: number; children: ReactNode }) {
  return (
    <div className="flex [&>svg]:h-full" style={{ height }}>
      {children}
    </div>
  );
}

/** 摆要用链接、要提交的组件, path 是假装打开的地址; action 假装服务端, 默认什么都不做 */
export function StoryRouter({
  path = "/",
  action = () => null,
  children,
}: {
  path?: string;
  action?: ActionFunction;
  children: ReactNode;
}) {
  const [router] = useState(() =>
    createMemoryRouter([{ path: "*", element: children, action }], {
      initialEntries: [path],
    }),
  );
  return <RouterProvider router={router} />;
}
