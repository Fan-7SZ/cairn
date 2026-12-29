import type { Meta, StoryObj } from "@storybook/react-vite";
import { type ReactNode, useState } from "react";
import { cardStateName, cardTypeName } from "#core/domain/card.ts";
import { taskStateName } from "#core/domain/task.ts";
import { currentLanguage, t } from "#core/utils/i18n.ts";
import { Badge } from "./badge.tsx";
import { Hovered, StoryRouter, StoryWidth } from "./story.tsx";
import {
  Table,
  TableBody,
  TableCell,
  TableGroup,
  TableHead,
  TableHeader,
  TableRow,
  TableRowLink,
} from "./table.tsx";

export default { title: "列表/表格" } satisfies Meta;

function SampleTable({ children }: { children?: ReactNode }) {
  return (
    <StoryRouter>
      <Table layout="cards">
        <TableHeader>
          <TableHead size="id">{t("web.designSystem.sample.id")}</TableHead>
          <TableHead>{t("web.designSystem.sample.title")}</TableHead>
          <TableHead hide={2} size="word">
            {t("web.designSystem.sample.type")}
          </TableHead>
          <TableHead size="badges">{t("web.designSystem.sample.state")}</TableHead>
          <TableHead hide={3} size="word">
            {t("web.designSystem.sample.version")}
          </TableHead>
          <TableHead hide={1} size="ids">
            {t("web.designSystem.sample.blockedBy")}
          </TableHead>
          <TableHead hide={1} size="ids">
            {t("web.designSystem.sample.links")}
          </TableHead>
        </TableHeader>
        {children}
      </Table>
    </StoryRouter>
  );
}

function SampleRow({ id, title }: { id: string; title: string }) {
  return (
    <TableRow>
      <TableCell strong>{id}</TableCell>
      <TableCell>
        <TableRowLink to={`/abcdef01/cards/${id}`}>{title}</TableRowLink>
      </TableCell>
      <TableCell hide={2}>{cardTypeName("debt", currentLanguage())}</TableCell>
      <TableCell>
        <Badge variant="warning">{cardStateName("validating")}</Badge>
      </TableCell>
      <TableCell hide={3}>0.2.0</TableCell>
      <TableCell hide={1}>C117</TableCell>
      <TableCell hide={1}>C71 C65</TableCell>
    </TableRow>
  );
}

const rows = (
  <>
    <SampleRow id="C118" title="设计系统补齐语义组件" />
    <SampleRow
      id="C104"
      title="看板共用一套滚动，当前项由焦点记，标题很长放不下的时候在这里换行，标题很长放不下的时候在这里换行，标题到第二行还放不下的时候才省略"
    />
  </>
);

export const Header: StoryObj = { name: "表头", render: () => <SampleTable /> };

export const Rows: StoryObj = {
  name: "表格行",
  render: () => (
    <SampleTable>
      <TableBody>{rows}</TableBody>
    </SampleTable>
  ),
};

export const HoveredRows: StoryObj = {
  name: "表格行，鼠标停上去",
  render: () => (
    <Hovered>
      <SampleTable>
        <TableBody>{rows}</TableBody>
      </SampleTable>
    </Hovered>
  ),
};

/** 摆一个点得动的分组 */
function SampleGroup({ name, from }: { name: string; from: boolean }) {
  const [open, setOpen] = useState(from);
  return (
    <TableGroup
      columns={3}
      hiddenColumns={[2, 1, 1]}
      name={name}
      count={2}
      open={open}
      onOpenChange={setOpen}
    >
      {rows}
    </TableGroup>
  );
}

export const Groups: StoryObj = {
  name: "分组行",
  render: () => (
    <SampleTable>
      <SampleGroup name="E4 视图" from />
      <SampleGroup name="E6 skill 优化" from={false} />
    </SampleTable>
  ),
};

/** 按中文或英文的几种宽度, 从宽到窄各摆一份 */
function EachWidth({ zh, en, children }: { zh: number[]; en: number[]; children: ReactNode }) {
  const widths = currentLanguage() === "en" ? en : zh;
  return widths.map((width) => (
    <StoryWidth key={width} width={width}>
      {children}
    </StoryWidth>
  ));
}

// 每一档最窄的宽度, 和 table.tsx 里收列的宽度一样; 最后一个再窄 40, 看左右滚动

export const CardWidths: StoryObj = {
  name: "卡片列表，各档宽度",
  render: () => (
    <EachWidth zh={[780, 564, 496, 428, 388]} en={[896, 680, 580, 480, 440]}>
      <SampleTable>
        <SampleGroup name="E4 视图" from />
      </SampleTable>
    </EachWidth>
  ),
};

/** 摆一张 Task 的表格, byCard 时「卡片」换成「状态」 */
function SampleTaskTable({ byCard = false }: { byCard?: boolean }) {
  const [open, setOpen] = useState(true);
  return (
    <StoryRouter>
      <Table layout={byCard ? "tasksByCard" : "tasks"}>
        <TableHeader>
          <TableHead size="id">{t("web.designSystem.sample.id")}</TableHead>
          <TableHead>{t("web.designSystem.sample.title")}</TableHead>
          {byCard ? (
            <TableHead size="badge">{t("web.designSystem.sample.state")}</TableHead>
          ) : (
            <TableHead hide={2} size="title">
              {t("web.property.card")}
            </TableHead>
          )}
          <TableHead hide={1} size="phrase">
            {t("web.designSystem.sample.blockedBy")}
          </TableHead>
          <TableHead size="longBadge">{t("web.lists.assignee")}</TableHead>
        </TableHeader>
        <TableGroup
          columns={byCard ? 4 : 3}
          hiddenColumns={byCard ? [1] : [1, 1]}
          name={byCard ? "C118 设计系统补齐语义组件" : taskStateName("verifying")}
          count={1}
          open={open}
          onOpenChange={setOpen}
        >
          <TableRow>
            <TableCell strong>T358</TableCell>
            <TableCell>
              <TableRowLink to="/abcdef01/tasks/T358">
                表格里的标题很长放不下的时候在这里换行，标题到第二行还放不下的时候才省略，标题到第二行还放不下的时候才省略
              </TableRowLink>
            </TableCell>
            {byCard ? (
              <TableCell>
                <Badge variant="warning">{taskStateName("verifying")}</Badge>
              </TableCell>
            ) : (
              <TableCell hide={2} tone="muted">
                C118 设计系统补齐语义组件
              </TableCell>
            )}
            <TableCell hide={1} tone="muted">
              T8 C117 +1
            </TableCell>
            <TableCell>
              <Badge variant="warning">{t("common.assignee.user")}</Badge>
            </TableCell>
          </TableRow>
        </TableGroup>
      </Table>
    </StoryRouter>
  );
}

export const TaskWidths: StoryObj = {
  name: "Task 列表，按状态排，各档宽度",
  render: () => (
    <EachWidth zh={[706, 570, 368, 328]} en={[794, 606, 404, 364]}>
      <SampleTaskTable />
    </EachWidth>
  ),
};

export const TaskByCardWidths: StoryObj = {
  name: "Task 列表，按卡片排，各档宽度",
  render: () => (
    <EachWidth zh={[606, 470, 430]} en={[694, 506, 466]}>
      <SampleTaskTable byCard />
    </EachWidth>
  ),
};
