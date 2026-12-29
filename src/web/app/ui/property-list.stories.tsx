import type { Meta, StoryObj } from "@storybook/react-vite";
import { PencilIcon } from "lucide-react";
import { cardStateName, cardTypeName } from "#core/domain/card.ts";
import { currentLanguage, t } from "#core/utils/i18n.ts";
import { Badge } from "./badge.tsx";
import { IconButton } from "./button.tsx";
import { TextLink } from "./link.tsx";
import {
  PropertyAside,
  PropertyEmpty,
  PropertyItem,
  PropertyList,
  PropertyText,
} from "./property-list.tsx";
import { StoryRouter } from "./story.tsx";

export default { title: "页面/右侧属性列", parameters: { layout: "fullscreen" } } satisfies Meta;

function Edit() {
  return (
    <IconButton variant="ghost" aria-label={t("web.list.edit")}>
      <PencilIcon />
    </IconButton>
  );
}

export const Properties: StoryObj = {
  name: "右侧属性列",
  render: () => (
    <StoryRouter>
      <PropertyAside>
        <PropertyList>
          <PropertyItem name={t("web.designSystem.sample.state")}>
            <Badge variant="warning">{cardStateName("validating")}</Badge>
          </PropertyItem>
          <PropertyItem name={t("web.designSystem.sample.type")}>
            <PropertyText>{cardTypeName("debt", currentLanguage())}</PropertyText>
          </PropertyItem>
          <PropertyItem name={t("web.designSystem.sample.version")}>
            <TextLink to="/">V2</TextLink>
          </PropertyItem>
          <PropertyItem name={t("web.designSystem.sample.epic")} action={<Edit />}>
            <PropertyText>E4 视图</PropertyText>
          </PropertyItem>
          <PropertyItem name={t("web.designSystem.sample.dependencies")} action={<Edit />}>
            <TextLink to="/">C117</TextLink>
            <Badge variant="success-soft">{cardStateName("done")}</Badge>
          </PropertyItem>
          <PropertyItem name={t("web.designSystem.sample.version")} action={<Edit />}>
            <PropertyEmpty>{t("web.designSystem.sample.unset")}</PropertyEmpty>
          </PropertyItem>
          <PropertyItem name={t("web.designSystem.sample.links")} action={<Edit />}>
            {["C117", "C104", "C68", "C71", "C90"].map((id) => (
              <TextLink key={id} to="/">
                {id}
              </TextLink>
            ))}
          </PropertyItem>
        </PropertyList>
      </PropertyAside>
    </StoryRouter>
  ),
};
