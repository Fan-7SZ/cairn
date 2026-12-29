import type { Meta, StoryObj } from "@storybook/react-vite";
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { t } from "#core/utils/i18n.ts";
import { Body, Caption, Code, Title } from "./text.tsx";

export default { title: "设计系统/颜色" } satisfies Meta;

/** 画一组颜色 */
function ColorGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <Title size="small">{title}</Title>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(16rem,1fr))] gap-3">{children}</div>
    </section>
  );
}

/** 画一个颜色: 色块、变量名和现在的值 */
function Color({ name }: { name: string }) {
  const swatch = useRef<HTMLDivElement>(null);
  const [value, setValue] = useState("");

  // 不写依赖: 切深浅色时变量名没变, 值变了, 每次画完都重新读
  useLayoutEffect(() => {
    if (swatch.current) {
      setValue(getComputedStyle(swatch.current).getPropertyValue(`--${name}`).trim());
    }
  });

  return (
    <div className="flex items-center gap-3">
      <div
        ref={swatch}
        className="size-10 shrink-0 rounded-md border"
        style={{ backgroundColor: `var(--${name})` }}
      />
      <div>
        <Body strong>{name}</Body>
        <Caption tone="muted">
          <Code size="small">{value}</Code>
        </Caption>
      </div>
    </div>
  );
}

export const Colors: StoryObj = {
  name: "颜色",
  render: () => (
    <div className="flex flex-col gap-6">
      <ColorGroup title={t("web.designSystem.colors.surface")}>
        <Color name="background" />
        <Color name="foreground" />
        <Color name="card" />
        <Color name="card-foreground" />
        <Color name="popover" />
        <Color name="popover-foreground" />
      </ColorGroup>
      <ColorGroup title={t("web.designSystem.colors.secondary")}>
        <Color name="secondary" />
        <Color name="secondary-foreground" />
        <Color name="muted" />
        <Color name="muted-foreground" />
        <Color name="accent" />
        <Color name="accent-foreground" />
      </ColorGroup>
      <ColorGroup title={t("web.designSystem.colors.line")}>
        <Color name="border" />
        <Color name="input" />
        <Color name="ring" />
      </ColorGroup>
      <ColorGroup title={t("web.designSystem.colors.sidebar")}>
        <Color name="sidebar" />
        <Color name="sidebar-foreground" />
        <Color name="sidebar-primary" />
        <Color name="sidebar-primary-foreground" />
        <Color name="sidebar-accent" />
        <Color name="sidebar-accent-foreground" />
        <Color name="sidebar-border" />
        <Color name="sidebar-ring" />
      </ColorGroup>
      <ColorGroup title={t("web.designSystem.colors.primary")}>
        <Color name="primary" />
        <Color name="primary-foreground" />
        <Color name="primary-muted" />
        <Color name="primary-border" />
        <Color name="primary-text" />
      </ColorGroup>
      <ColorGroup title={t("web.designSystem.colors.success")}>
        <Color name="success" />
        <Color name="success-foreground" />
        <Color name="success-muted" />
        <Color name="success-border" />
        <Color name="success-text" />
      </ColorGroup>
      <ColorGroup title={t("web.designSystem.colors.warning")}>
        <Color name="warning" />
        <Color name="warning-foreground" />
        <Color name="warning-muted" />
        <Color name="warning-border" />
        <Color name="warning-text" />
      </ColorGroup>
      <ColorGroup title={t("web.designSystem.colors.destructive")}>
        <Color name="destructive" />
        <Color name="destructive-foreground" />
        <Color name="destructive-muted" />
        <Color name="destructive-border" />
        <Color name="destructive-text" />
      </ColorGroup>
    </div>
  ),
};
