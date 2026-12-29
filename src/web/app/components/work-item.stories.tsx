import type { Meta, StoryObj } from "@storybook/react-vite";
import { List } from "../ui/list.tsx";
import { Hovered, StoryColumn, StoryRouter } from "../ui/story.tsx";
import { CardItem, TaskItem } from "./work-item.tsx";

export default { title: "列表/卡片和 Task 行" } satisfies Meta;

const LONG = "设计系统补齐语义组件，业务视图不再用 Box 自己拼，标题很长放不下的时候在这里省略";

export const Tasks: StoryObj = {
  name: "Task",
  render: () => (
    <StoryRouter>
      <List>
        <TaskItem
          to="/abcdef01/tasks/T358"
          id="T358"
          title="手测清单改成版本编号"
          assignment={{ assignee: "subagent", result: null }}
          state="doing"
        />
        <TaskItem
          to="/abcdef01/tasks/T359"
          id="T359"
          title={LONG.repeat(3)}
          parent="C149"
          assignment={{ assignee: "user", result: "passed" }}
          state="verifying"
        />
        <TaskItem to="/abcdef01/tasks/T360" id="T360" title="代码架构页补两处" state="dropped" />
      </List>
    </StoryRouter>
  ),
};

export const Cards: StoryObj = {
  name: "卡片",
  render: () => (
    <StoryRouter>
      <List>
        <CardItem
          to="/abcdef01/cards/C118"
          id="C118"
          title={LONG}
          assignment={{ assignee: "agent", result: null }}
          state="validating"
        />
        <CardItem to="/abcdef01/cards/C9" id="C9" title="卡片列表的筛选" parent="V2" state="done" />
      </List>
    </StoryRouter>
  ),
};

export const Narrow: StoryObj = {
  name: "窄的时候，标签换到标题下面",
  render: () => (
    <StoryColumn>
      <StoryRouter>
        <List>
          <TaskItem
            to="/abcdef01/tasks/T359"
            id="T359"
            title={LONG}
            assignment={{ assignee: "user", result: null }}
            state="verifying"
          />
          <CardItem to="/abcdef01/cards/C118" id="C118" title={LONG} state="validating" />
        </List>
      </StoryRouter>
    </StoryColumn>
  ),
};

export const Hover: StoryObj = {
  name: "鼠标停上去",
  render: () => (
    <Hovered>
      <StoryRouter>
        <List>
          <TaskItem
            to="/abcdef01/tasks/T358"
            id="T358"
            title="手测清单改成版本编号"
            assignment={{ assignee: "subagent", result: null }}
            state="doing"
          />
        </List>
      </StoryRouter>
    </Hovered>
  ),
};
