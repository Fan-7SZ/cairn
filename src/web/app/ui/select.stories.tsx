import type { Meta, StoryObj } from "@storybook/react-vite";
import { cardStateName } from "#core/domain/card.ts";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger } from "./select.tsx";
import { Focused, StoryColumn, StoryRow } from "./story.tsx";

export default { title: "基础/下拉选择" } satisfies Meta;

/** 摆一个能点开的下拉选择 */
function SampleSelect({
  label,
  value,
  disabled,
}: {
  label: string;
  value?: string;
  disabled?: boolean;
}) {
  const items = [
    { value: "developing", label: cardStateName("developing") },
    { value: "discussing", label: cardStateName("discussing") },
  ];
  return (
    <StoryColumn>
      <Select items={items} defaultValue={value ?? null} disabled={disabled}>
        <SelectTrigger aria-label={label} />
        <SelectContent>
          <SelectGroup>
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </StoryColumn>
  );
}

export const Selects: StoryObj = {
  name: "Select",
  render: () => (
    <>
      <StoryRow name="default / filled">
        <SampleSelect label="default" />
        <SampleSelect label="filled" value="developing" />
      </StoryRow>
      <StoryRow name="focus / disabled">
        <Focused>
          <SampleSelect label="focus" />
        </Focused>
        <SampleSelect label="disabled" value="developing" disabled />
      </StoryRow>
    </>
  ),
};
