import type { Meta, StoryObj } from "@storybook/react-vite";
import {
  Conversation,
  ConversationNote,
  ConversationStep,
  ConversationSteps,
  ConversationText,
  ConversationTurn,
} from "./conversation.tsx";
import { MarkdownCode } from "./markdown.tsx";
import { PageText } from "./page.tsx";

export default { title: "基础/对话" } satisfies Meta;

export const Conversations: StoryObj = {
  name: "Conversation",
  render: () => (
    <PageText>
      <Conversation>
        <ConversationTurn speaker="You">
          <ConversationText>
            <MarkdownCode size="medium">/cairn-refine C1</MarkdownCode>
          </ConversationText>
        </ConversationTurn>
        <ConversationTurn speaker="Agent">
          <ConversationSteps>
            <ConversationStep tool="Skill">cairn-guide</ConversationStep>
            <ConversationStep tool="Bash">cairn card show C1</ConversationStep>
          </ConversationSteps>
          <ConversationText>
            收件箱和待办池里没有重复的卡片。C1 在待办池里，可以开始梳理，我把它推进到梳理中。
          </ConversationText>
          <ConversationSteps>
            <ConversationStep tool="Bash">cairn card refine C1</ConversationStep>
            <ConversationStep tool="Read">css/style.css</ConversationStep>
            <ConversationStep tool="Read">index.html</ConversationStep>
          </ConversationSteps>
          <ConversationText>
            Q2 -
            切换控件：「让读者手动切换」需要一个控件。做成两档（浅色、深色）……还是三档（自动、浅色、深色），让读者手动切换之后还能回到「跟随系统」？
          </ConversationText>
          <ConversationNote>➡️ 两档：能满足写下的需求……控件也更简单</ConversationNote>
        </ConversationTurn>
        <ConversationTurn speaker="You">
          <ConversationText>
            Q2：做成三档，自动、浅色、深色。我希望读者可以回到跟随系统。其他都按你推荐的来。
          </ConversationText>
        </ConversationTurn>
      </Conversation>
    </PageText>
  ),
};
