import type { ReactNode } from "react";
import { Body, Caption, Code } from "./text.tsx";

// 和 agent 的一段对话: Conversation 里从上往下放 ConversationTurn;
// 一个人的一段里照先后放 ConversationText、ConversationNote、ConversationSteps

/** 画对话的外框 */
export function Conversation({ children }: { children: ReactNode }) {
  return (
    <dl data-slot="conversation" className="rounded-[12px] border">
      {children}
    </dl>
  );
}

/** 画一个人的一段, 左边写谁说的, 右边各块从上往下排 */
export function ConversationTurn({
  speaker,
  children,
}: {
  speaker: "Agent" | "You";
  children: ReactNode;
}) {
  return (
    <div className="flex px-4 py-3.5 not-first:border-t">
      <dt className="w-17 shrink-0 pt-0.5">
        <Caption strong tone={speaker === "You" ? "primary" : "muted"}>
          {speaker}
        </Caption>
      </dt>
      <dd className="flex min-w-0 flex-1 flex-col gap-2.5 wrap-anywhere">{children}</dd>
    </div>
  );
}

/** 画说的话 */
export function ConversationText({ children }: { children: ReactNode }) {
  return <Body>{children}</Body>;
}

/** 画颜色浅的话, 比如推荐答案 */
export function ConversationNote({ children }: { children: ReactNode }) {
  return <Body tone="muted">{children}</Body>;
}

/** 画做过的几件事, 里面放 ConversationStep */
export function ConversationSteps({ children }: { children: ReactNode }) {
  return <ul className="flex flex-col gap-1">{children}</ul>;
}

/** 画做过的一件事, 左边工具名, 右边内容 */
export function ConversationStep({ tool, children }: { tool: string; children: string }) {
  return (
    <li className="flex gap-2">
      <span className="flex w-9 shrink-0">
        <Caption as="span" tone="muted">
          {tool}
        </Caption>
      </span>
      <span className="flex min-w-0 flex-1">
        <Code size="small" tone="muted">
          {children}
        </Code>
      </span>
    </li>
  );
}
