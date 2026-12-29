import type { Meta, StoryObj } from "@storybook/react-vite";
import { cardStateName } from "#core/domain/card.ts";
import { t } from "#core/utils/i18n.ts";
import { Field, FieldDescription, FieldError, FieldLabel } from "./field.tsx";
import { Input } from "./input.tsx";
import { RadioGroup, RadioGroupItem } from "./radio-group.tsx";
import { StoryColumn, StoryRow } from "./story.tsx";

export default { title: "基础/字段" } satisfies Meta;

export const Fields: StoryObj = {
  name: "Field",
  render: () => {
    const input = <Input placeholder={t("web.designSystem.sample.input")} />;
    const title = t("web.designSystem.sample.title");
    const hint = t("web.designSystem.sample.hint");
    return (
      <>
        <StoryRow name="default / error">
          <StoryColumn>
            <Field>
              <FieldLabel>{title}</FieldLabel>
              {input}
            </Field>
          </StoryColumn>
          <StoryColumn>
            <Field invalid>
              <FieldLabel>{title}</FieldLabel>
              {input}
              <FieldError>{hint}</FieldError>
            </Field>
          </StoryColumn>
        </StoryRow>
        <StoryRow name="optional / radio group">
          <StoryColumn>
            <Field>
              <FieldLabel optional>{title}</FieldLabel>
              {input}
              <FieldDescription>{hint}</FieldDescription>
            </Field>
          </StoryColumn>
          <StoryColumn>
            <Field>
              <FieldLabel>{title}</FieldLabel>
              <RadioGroup defaultValue="developing" orientation="horizontal">
                <RadioGroupItem value="developing">{cardStateName("developing")}</RadioGroupItem>
                <RadioGroupItem value="discussing">{cardStateName("discussing")}</RadioGroupItem>
              </RadioGroup>
            </Field>
          </StoryColumn>
        </StoryRow>
      </>
    );
  },
};
