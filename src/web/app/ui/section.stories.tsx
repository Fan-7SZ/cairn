import type { Meta, StoryObj } from "@storybook/react-vite";
import { PlusIcon } from "lucide-react";
import { t } from "#core/utils/i18n.ts";
import { Button } from "./button.tsx";
import { List, ListEmpty } from "./list.tsx";
import { LockHint } from "./lock-hint.tsx";
import { Section, SectionActions, SectionCount, SectionHeader, SectionTitle } from "./section.tsx";
import { Body } from "./text.tsx";

export default { title: "页面/分区标题" } satisfies Meta;

export const Header: StoryObj = {
  name: "分区标题",
  render: () => (
    <Section>
      <SectionHeader>
        <SectionTitle>{t("web.tree.materials")}</SectionTitle>
        <SectionCount>7</SectionCount>
        <SectionActions>
          <Button variant="outline" size="sm">
            <PlusIcon />
            {t("web.designSystem.sample.add")}
          </Button>
        </SectionActions>
      </SectionHeader>
    </Section>
  ),
};

export const Locked: StoryObj = {
  name: "带锁",
  render: () => (
    <Section>
      <SectionHeader>
        <SectionTitle>{t("web.section.acceptance")}</SectionTitle>
        <SectionCount>6</SectionCount>
        <LockHint reason={t("web.lock.done")} />
      </SectionHeader>
      <SectionHeader>
        <SectionTitle>{t("web.section.criteria")}</SectionTitle>
        <LockHint reason={t("web.lock.verified")} />
        <SectionActions>
          <Body as="span" tone="muted">
            {t("web.lock.verified")}
          </Body>
        </SectionActions>
      </SectionHeader>
    </Section>
  ),
};

export const WithContent: StoryObj = {
  name: "下面有内容",
  render: () => (
    <Section>
      <SectionHeader>
        <SectionTitle>{t("web.tree.tasks")}</SectionTitle>
      </SectionHeader>
      <List>
        <ListEmpty>{t("web.list.none")}</ListEmpty>
      </List>
    </Section>
  ),
};
