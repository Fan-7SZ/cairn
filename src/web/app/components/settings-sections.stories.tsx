import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import type { Languages } from "#core/services/config.ts";
import type { Appearance, Editor } from "#core/store/schemas/web.ts";
import { AppearanceSection, EditorSection, LanguageSection } from "./settings-sections.tsx";

export default { title: "页面/设置" } satisfies Meta;

function Language() {
  const [languages, setLanguages] = useState<Languages>({ project: "zh-CN", output: "zh-CN" });
  return (
    <LanguageSection
      languages={languages}
      onChange={(setting, language) => setLanguages({ ...languages, [setting]: language })}
    />
  );
}

export const LanguageStory: StoryObj = { name: "语言", render: () => <Language /> };

function Theme() {
  const [appearance, setAppearance] = useState<Appearance>("system");
  return <AppearanceSection appearance={appearance} onChange={setAppearance} />;
}

export const AppearanceStory: StoryObj = { name: "外观", render: () => <Theme /> };

function DefaultEditor() {
  const [editor, setEditor] = useState<Editor>("system");
  return <EditorSection editor={editor} onChange={setEditor} />;
}

export const EditorStory: StoryObj = { name: "编辑器", render: () => <DefaultEditor /> };
