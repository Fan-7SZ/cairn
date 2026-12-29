import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ReactNode } from "react";
import type { Assignment } from "#core/domain/assignee.ts";
import type { CardState, CardType } from "#core/domain/card.ts";
import { PropertyAside, PropertyList } from "../ui/property-list.tsx";
import { StoryRouter } from "../ui/story.tsx";
import { HintedCardStateBadge, MarkBadge } from "./state-badge.tsx";
import {
  type CardVersion,
  CheckProperty,
  StateProperty,
  TypeProperty,
  VersionProperty,
} from "./state-properties.tsx";

export default {
  title: "页面/状态、核对、类型、版本",
  parameters: { layout: "fullscreen" },
} satisfies Meta;

/** 摆右侧一列 */
function Aside({ children }: { children: ReactNode }) {
  return (
    <StoryRouter>
      <PropertyAside>
        <PropertyList>{children}</PropertyList>
      </PropertyAside>
    </StoryRouter>
  );
}

/** 摆一张卡片的三行 */
function Properties({
  state,
  delayed = false,
  type,
  version,
}: {
  state: CardState;
  delayed?: boolean;
  type: CardType | null;
  version: CardVersion;
}) {
  return (
    <Aside>
      <StateProperty>
        <HintedCardStateBadge state={state} />
        {delayed && <MarkBadge mark="delayed" />}
      </StateProperty>
      <TypeProperty type={type} />
      <VersionProperty version={version} />
    </Aside>
  );
}

/** 摆确认中的状态和核对两行 */
function Checking({ assignment }: { assignment: Assignment | null }) {
  return (
    <Aside>
      <StateProperty>
        <HintedCardStateBadge state="validating" />
      </StateProperty>
      <CheckProperty assignment={assignment} />
    </Aside>
  );
}

export const Unchecked: StoryObj = {
  name: "核对，没标过",
  render: () => <Checking assignment={null} />,
};

export const Passed: StoryObj = {
  name: "核对，通过",
  render: () => <Checking assignment={{ assignee: "user", result: "passed" }} />,
};

export const CheckedByAgent: StoryObj = {
  name: "核对，标着 agent",
  render: () => <Checking assignment={{ assignee: "agent", result: null }} />,
};

export const Unreleased: StoryObj = {
  name: "没发布的版本，写编号",
  render: () => <Properties state="validating" type="debt" version={{ id: "V2", label: "V2" }} />,
};

export const Released: StoryObj = {
  name: "发布了的版本写版本号",
  render: () => <Properties state="done" type="story" version={{ id: "V1", label: "0.1.0" }} />,
};

export const Delayed: StoryObj = {
  name: "推迟过的",
  render: () => <Properties state="ready" delayed type="story" version={null} />,
};

export const ProductLayer: StoryObj = {
  name: "Spike，在产品层",
  render: () => <Properties state="exploring" type="spike" version="product" />,
};

export const None: StoryObj = {
  name: "没有类型和版本",
  render: () => <Properties state="pool" type={null} version={null} />,
};
