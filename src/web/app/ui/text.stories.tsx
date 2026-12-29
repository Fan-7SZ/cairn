import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ReactNode } from "react";
import { t } from "#core/utils/i18n.ts";
import { Body, Caption, Code, Display, Title } from "./text.tsx";

export default { title: "设计系统/文字" } satisfies Meta;

/** 画一条文字样式: 左边名字和用在哪, 右边用这条样式写的一句 */
function TextStyle({
  name,
  usage,
  children,
}: {
  name: string;
  usage: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center gap-8 border-b py-4">
      <div className="w-80 shrink-0">
        <Body strong>{name}</Body>
        <Caption tone="muted">{usage}</Caption>
      </div>
      {children}
    </div>
  );
}

export const Texts: StoryObj = {
  name: "文字",
  render: () => {
    const sample = t("web.designSystem.text.sample");
    return (
      <div>
        <TextStyle name="display" usage={t("web.designSystem.text.display")}>
          <Display>{sample}</Display>
        </TextStyle>
        <TextStyle name="title-large" usage={t("web.designSystem.text.titleLarge")}>
          <Title size="large">{sample}</Title>
        </TextStyle>
        <TextStyle name="title-medium" usage={t("web.designSystem.text.titleMedium")}>
          <Title size="medium">{sample}</Title>
        </TextStyle>
        <TextStyle name="title-small" usage={t("web.designSystem.text.titleSmall")}>
          <Title size="small">{sample}</Title>
        </TextStyle>
        <TextStyle name="title-small-strong" usage={t("web.designSystem.text.titleSmallStrong")}>
          <Title size="small" strong>
            {sample}
          </Title>
        </TextStyle>
        <TextStyle name="body-large" usage={t("web.designSystem.text.bodyLarge")}>
          <Body size="large">{sample}</Body>
        </TextStyle>
        <TextStyle name="body-large-strong" usage={t("web.designSystem.text.bodyLargeStrong")}>
          <Body size="large" strong>
            {sample}
          </Body>
        </TextStyle>
        <TextStyle name="body-medium" usage={t("web.designSystem.text.bodyMedium")}>
          <Body>{sample}</Body>
        </TextStyle>
        <TextStyle name="body-medium-strong" usage={t("web.designSystem.text.bodyMediumStrong")}>
          <Body strong>{sample}</Body>
        </TextStyle>
        <TextStyle name="body-small" usage={t("web.designSystem.text.bodySmall")}>
          <Body size="small">{sample}</Body>
        </TextStyle>
        <TextStyle name="caption" usage={t("web.designSystem.text.caption")}>
          <Caption>{sample}</Caption>
        </TextStyle>
        <TextStyle name="caption-strong" usage={t("web.designSystem.text.captionStrong")}>
          <Caption strong>{sample}</Caption>
        </TextStyle>
        <TextStyle name="code-large" usage={t("web.designSystem.text.codeLarge")}>
          <Code size="large">{sample}</Code>
        </TextStyle>
        <TextStyle name="code-medium" usage={t("web.designSystem.text.codeMedium")}>
          <Code>{sample}</Code>
        </TextStyle>
        <TextStyle name="code-small" usage={t("web.designSystem.text.codeSmall")}>
          <Code size="small">{sample}</Code>
        </TextStyle>
      </div>
    );
  },
};
