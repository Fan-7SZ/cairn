import { LANGUAGES, languageName } from "#core/domain/language.ts";
import type { LanguageSetting, Languages } from "#core/services/config.ts";
import type { Appearance, Editor } from "#core/store/schemas/web.ts";
import { type Language, t } from "#core/utils/i18n.ts";
import { List, ListItem, ListItemChoices, ListItemContent, ListItemLabel } from "../ui/list.tsx";
import { RadioGroup, RadioGroupItem } from "../ui/radio-group.tsx";
import { Section, SectionHeader, SectionTitle } from "../ui/section.tsx";
import { Body } from "../ui/text.tsx";

// 设置页里点选的几项: 语言、外观、编辑器

/** 描述能选的一个值 */
type Choice<Value> = { value: Value; label: string };

/** 画一项设置: 名称、说明, 右边选一个, 放不下时选项换到下一行, 还没选过时 value 是 null */
export function ChoiceItem<Value extends string>({
  name,
  hint,
  choices,
  value,
  onChange,
}: {
  name: string;
  hint: string;
  choices: Choice<Value>[];
  value: Value | null;
  onChange: (value: Value) => void;
}) {
  return (
    <ListItem>
      <ListItemChoices
        choices={
          <RadioGroup<Value | null>
            aria-label={name}
            orientation="horizontal"
            value={value}
            onValueChange={(next) => next !== null && onChange(next)}
          >
            {choices.map((choice) => (
              <RadioGroupItem key={choice.value} value={choice.value}>
                {choice.label}
              </RadioGroupItem>
            ))}
          </RadioGroup>
        }
      >
        <ListItemLabel>
          <Body as="span" strong>
            {name}
          </Body>
        </ListItemLabel>
        <ListItemContent>
          <Body as="span" tone="muted">
            {hint}
          </Body>
        </ListItemContent>
      </ListItemChoices>
    </ListItem>
  );
}

/** 画项目语言和输出语言 */
export function LanguageSection({
  languages,
  onChange,
}: {
  languages: Languages;
  onChange: (setting: LanguageSetting, language: Language) => void;
}) {
  const choices = LANGUAGES.map((each) => ({ value: each, label: languageName(each) }));
  return (
    <Section>
      <SectionHeader>
        <SectionTitle>{t("web.settings.language")}</SectionTitle>
      </SectionHeader>
      <List>
        <ChoiceItem
          name={t("web.settings.projectLanguage")}
          hint={t("web.settings.projectLanguageHint")}
          choices={choices}
          value={languages.project}
          onChange={(language) => onChange("project", language)}
        />
        <ChoiceItem
          name={t("web.settings.outputLanguage")}
          hint={t("web.settings.outputLanguageHint")}
          choices={choices}
          value={languages.output}
          onChange={(language) => onChange("output", language)}
        />
      </List>
    </Section>
  );
}

/** 画外观 */
export function AppearanceSection({
  appearance,
  onChange,
}: {
  appearance: Appearance;
  onChange: (appearance: Appearance) => void;
}) {
  return (
    <Section>
      <SectionHeader>
        <SectionTitle>{t("web.settings.appearance")}</SectionTitle>
      </SectionHeader>
      <List>
        <ChoiceItem
          name={t("web.settings.theme")}
          hint={t("web.settings.themeHint")}
          choices={[
            { value: "system", label: t("web.settings.system") },
            { value: "light", label: t("web.settings.light") },
            { value: "dark", label: t("web.settings.dark") },
          ]}
          value={appearance}
          onChange={onChange}
        />
      </List>
    </Section>
  );
}

/** 画打开文字文件用的编辑器 */
export function EditorSection({
  editor,
  onChange,
}: {
  editor: Editor;
  onChange: (editor: Editor) => void;
}) {
  return (
    <Section>
      <SectionHeader>
        <SectionTitle>{t("web.settings.editor")}</SectionTitle>
      </SectionHeader>
      <List>
        <ChoiceItem
          name={t("web.settings.defaultEditor")}
          hint={t("web.settings.defaultEditorHint")}
          choices={[
            { value: "system", label: t("web.settings.systemEditor") },
            { value: "vscode", label: t("web.settings.vsCode") },
          ]}
          value={editor}
          onChange={onChange}
        />
      </List>
    </Section>
  );
}
