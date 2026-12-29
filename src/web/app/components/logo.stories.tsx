import type { Meta, StoryObj } from "@storybook/react-vite";
import { StoryHeight, StoryRow } from "../ui/story.tsx";
import { Logo, LogoWithName } from "./logo.tsx";

export default { title: "设计系统/logo" } satisfies Meta;

export const Logos: StoryObj = {
  name: "logo",
  render: () => (
    <>
      {[16, 18, 24].map((height) => (
        <StoryRow key={height} name={`图标，${height}px`}>
          <StoryHeight height={height}>
            <Logo />
          </StoryHeight>
        </StoryRow>
      ))}
      {[18, 24].map((height) => (
        <StoryRow key={height} name={`图标加字标，${height}px`}>
          <StoryHeight height={height}>
            <LogoWithName />
          </StoryHeight>
        </StoryRow>
      ))}
    </>
  ),
};
