import type { Meta, StoryObj } from "@storybook/react-vite";
import { List } from "../ui/list.tsx";
import { Hovered, StoryRouter } from "../ui/story.tsx";
import { CheckRecordItem } from "./check-record-item.tsx";

export default { title: "列表/核对记录行" } satisfies Meta;

const TO = "/abcdef01/versions/V2/checks/2026-12-22-round-1.md";

export const Records: StoryObj = {
  name: "核对记录",
  render: () => (
    <StoryRouter>
      <List>
        <CheckRecordItem to={TO} round={2} date="2026-12-23" />
        <CheckRecordItem to={TO} round={1} date="2026-12-22" from="V5" />
        <CheckRecordItem to={TO} name="手写的记录.md" />
      </List>
    </StoryRouter>
  ),
};

export const Hover: StoryObj = {
  name: "鼠标停上去",
  render: () => (
    <Hovered>
      <StoryRouter>
        <List>
          <CheckRecordItem to={TO} round={1} date="2026-12-22" />
        </List>
      </StoryRouter>
    </Hovered>
  ),
};
