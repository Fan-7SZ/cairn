import type { ReactNode } from "react";
import { Body, Title } from "./text.tsx";

// 正文里的一个分区: 一行标题, 下面是内容

/** 画分区的外框 */
export function Section({ children }: { children: ReactNode }) {
  return <section className="flex flex-col gap-3">{children}</section>;
}

/** 画标题这一行 */
export function SectionHeader({ children }: { children: ReactNode }) {
  return <div className="flex h-7 items-center gap-2">{children}</div>;
}

/** 画标题 */
export function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <Title as="h2" size="small" strong>
      {children}
    </Title>
  );
}

/** 画标题右边的数量 */
export function SectionCount({ children }: { children: ReactNode }) {
  return (
    <Body as="span" tone="muted">
      {children}
    </Body>
  );
}

/** 画标题右边的一句说明, 放不下时省略 */
export function SectionNote({ children }: { children: ReactNode }) {
  return (
    <span className="flex min-w-0 *:truncate">
      <Body as="span" tone="muted">
        {children}
      </Body>
    </span>
  );
}

/** 画靠右的说明和按钮 */
export function SectionActions({ children }: { children: ReactNode }) {
  return <div className="ml-auto flex items-center gap-2">{children}</div>;
}

/** 画没有框的一段文字, 照原来的换行 */
export function SectionPlainText({ children }: { children: ReactNode }) {
  return <div className="whitespace-pre-wrap wrap-anywhere">{children}</div>;
}

/** 画加了框的一段文字 */
export function SectionText({ children }: { children: string }) {
  return (
    <div className="rounded-lg border px-3 py-2.5 whitespace-pre-wrap wrap-anywhere">
      <Body>{children}</Body>
    </div>
  );
}
