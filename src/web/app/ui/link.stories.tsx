import type { Meta, StoryObj } from "@storybook/react-vite";
import { InlineLink, TextLink } from "./link.tsx";
import { Focused, StoryRouter, StoryRow } from "./story.tsx";
import { Body } from "./text.tsx";

export default { title: "列表/链接" } satisfies Meta;

export const Links: StoryObj = {
  name: "链接",
  render: () => (
    <StoryRouter>
      <StoryRow name="TextLink">
        <TextLink to="/">组件树.md</TextLink>
        <Focused>
          <TextLink to="/">组件树.md</TextLink>
        </Focused>
      </StoryRow>
      <StoryRow name="InlineLink">
        <Body>
          对照 <InlineLink to="/">组件树.md</InlineLink> 逐条核对
        </Body>
      </StoryRow>
    </StoryRouter>
  ),
};
