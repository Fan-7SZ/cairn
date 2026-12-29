import type { Meta, StoryObj } from "@storybook/react-vite";
import { cardStateName } from "#core/domain/card.ts";
import { versionTypeName } from "#core/domain/version.ts";
import { t } from "#core/utils/i18n.ts";
import {
  RadioCard,
  RadioCards,
  RadioCardText,
  RadioGroup,
  RadioGroupItem,
} from "./radio-group.tsx";
import { Focused, StoryRow } from "./story.tsx";

export default { title: "基础/单选" } satisfies Meta;

/** 摆两项, 选中后一项 */
function SampleRadioGroup({
  label,
  orientation,
}: {
  label: string;
  orientation?: "vertical" | "horizontal";
}) {
  return (
    <RadioGroup aria-label={label} defaultValue="pool" orientation={orientation}>
      <RadioGroupItem value="inbox">{cardStateName("inbox")}</RadioGroupItem>
      <RadioGroupItem value="pool">{cardStateName("pool")}</RadioGroupItem>
    </RadioGroup>
  );
}

export const RadioGroups: StoryObj = {
  name: "RadioGroup 项",
  render: () => (
    <>
      <StoryRow name="horizontal">
        <SampleRadioGroup label="horizontal" orientation="horizontal" />
      </StoryRow>
      <StoryRow name="vertical">
        <SampleRadioGroup label="vertical" />
      </StoryRow>
      <StoryRow name="focus">
        <Focused>
          <SampleRadioGroup label="focus" orientation="horizontal" />
        </Focused>
      </StoryRow>
      <StoryRow name="hint">
        <RadioGroup aria-label="hint" defaultValue="developing">
          <RadioGroupItem value="developing" hint={t("web.dialog.back.fixProblems")}>
            {cardStateName("developing")}
          </RadioGroupItem>
          <RadioGroupItem value="discussing" hint={t("web.dialog.back.changeApproach")}>
            {cardStateName("discussing")}
          </RadioGroupItem>
        </RadioGroup>
      </StoryRow>
      <StoryRow name="reason">
        <RadioGroup aria-label="reason" defaultValue="y">
          <RadioGroupItem value="y">{versionTypeName("y")}</RadioGroupItem>
          <RadioGroupItem value="z" reason={t("web.dialog.pick.storyNotInPatch")}>
            {versionTypeName("z")}
          </RadioGroupItem>
        </RadioGroup>
      </StoryRow>
    </>
  ),
};

export const Cards: StoryObj = {
  name: "RadioCards 选版本的一行",
  render: () => (
    <RadioCards aria-label="versions" defaultValue="V2">
      <RadioCard value="V2">
        V2
        <RadioCardText>进一步完善 cli 界面和交互逻辑</RadioCardText>
      </RadioCard>
      <RadioCard value="V3">
        V3
        <RadioCardText>web UI</RadioCardText>
      </RadioCard>
      <RadioCard value="V4" reason="修复版本不放 Story">
        V4
        <RadioCardText>修几个小问题</RadioCardText>
      </RadioCard>
    </RadioCards>
  ),
};
