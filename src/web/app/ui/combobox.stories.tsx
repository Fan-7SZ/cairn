import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { t } from "#core/utils/i18n.ts";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxFooter,
  ComboboxInput,
  ComboboxItem,
  ComboboxItemText,
  ComboboxList,
} from "./combobox.tsx";
import { StoryDialogWidth } from "./story.tsx";

export default { title: "基础/搜索" } satisfies Meta;

const items = ["C11", "C113", "C118"];

/** 摆一个搜编号的框, 最后一条不能挑 */
function Search() {
  const [query, setQuery] = useState("");
  const found = items.filter((item) => item.includes(query));
  return (
    <StoryDialogWidth>
      <Combobox
        items={found}
        query={query}
        onQueryChange={setQuery}
        onSelect={(item) => setQuery(item)}
      >
        <ComboboxInput placeholder="C11" aria-label={t("web.designSystem.sample.id")} />
        <ComboboxContent>
          <ComboboxList>
            {found.map((item) => (
              <ComboboxItem key={item} value={item} disabled={item === "C118"}>
                <ComboboxItemText
                  hint={item === "C118" ? t("web.designSystem.sample.hint") : undefined}
                >
                  {item}
                </ComboboxItemText>
              </ComboboxItem>
            ))}
          </ComboboxList>
          <ComboboxEmpty>{t("web.designSystem.sample.empty")}</ComboboxEmpty>
          {found.length > 0 && <ComboboxFooter>{found.length}</ComboboxFooter>}
        </ComboboxContent>
      </Combobox>
    </StoryDialogWidth>
  );
}

export const Default: StoryObj = { name: "Combobox", render: () => <Search /> };
