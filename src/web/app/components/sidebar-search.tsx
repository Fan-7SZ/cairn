import { useRef, useState } from "react";
import { useNavigate } from "react-router";
import type { VersionBrief } from "#core/services/web-lists.ts";
import { t } from "#core/utils/i18n.ts";
import type { PageError } from "../page-error.ts";
import {
  type FoundGroup,
  type FoundItem,
  type LoadedSearch,
  searchAll,
  useSearchData,
} from "../search.ts";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxError,
  ComboboxFooter,
  ComboboxGroup,
  ComboboxInput,
  ComboboxItem,
  ComboboxItemText,
  ComboboxList,
} from "../ui/combobox.tsx";
import { ListItemId, ListItemNote } from "../ui/list.tsx";
import { Body } from "../ui/text.tsx";
import { pageErrorTitle } from "./error-page.tsx";
import { ObjectStateBadge } from "./object-picker.tsx";
import { VersionStateBadge } from "./state-badge.tsx";

// 侧栏的搜索框和浮在下面的结果

function groupName(kind: FoundGroup["kind"]): string {
  switch (kind) {
    case "card":
      return t("web.search.cards");
    case "task":
      return t("web.search.tasks");
    case "version":
      return t("web.search.versions");
  }
}

/** 返回一条的页面地址, 不带项目 */
function pathOf({ kind, id }: FoundItem): string {
  switch (kind) {
    case "card":
      return `/cards/${id}`;
    case "task":
      return `/tasks/${id}`;
    case "version":
      return `/versions/${id}`;
  }
}

/** 画版本, 已发布的写版本号, 编号写在后面 */
function VersionResult({ id, number, goal, state }: VersionBrief) {
  return (
    <>
      <ListItemId>{number ?? id}</ListItemId>
      {number !== null && <ListItemNote>{id}</ListItemNote>}
      <ComboboxItemText>
        {goal || (
          <Body as="span" tone="muted">
            {t("web.text.noGoal")}
          </Body>
        )}
      </ComboboxItemText>
      <VersionStateBadge state={state} />
    </>
  );
}

function Result({ item }: { item: FoundItem }) {
  if (item.kind === "version") return <VersionResult {...item} />;
  return (
    <>
      <ListItemId>{item.id}</ListItemId>
      <ComboboxItemText>{item.title}</ComboboxItemText>
      <ObjectStateBadge object={item} />
    </>
  );
}

/** 返回错误标题下面的一行: 哪个文件、报错的原文 */
function errorDetail(error: PageError): string | undefined {
  switch (error.kind) {
    case "invalidFile":
      return error.file;
    case "projectNotFound":
      return error.path;
    case "unexpected":
      return error.message;
    case "notFound":
    case "pageNotFound":
      return undefined;
  }
}

function SearchError({ error }: { error: PageError }) {
  const detail = errorDetail(error);
  const problems = error.kind === "invalidFile" ? error.problems : [];
  return (
    <ComboboxError>
      <Body strong tone="destructive">
        {pageErrorTitle(error)}
      </Body>
      {detail && <Body tone="muted">{detail}</Body>}
      {problems.map(({ field, message }) => (
        <Body key={`${field} ${message}`}>
          {field ? t("web.search.problem", { field, message }) : message}
        </Body>
      ))}
    </ComboboxError>
  );
}

/** 画搜索框和结果, 还没读到数据时不出结果; onType 在每次打字时调 */
export function SearchBox({
  loaded,
  onFocus,
  onType,
  onOpen,
}: {
  loaded: LoadedSearch | undefined;
  onFocus: () => void;
  onType: () => void;
  onOpen: (item: FoundItem) => void;
}) {
  const [query, setQuery] = useState("");
  // 清空以后结果还要一会儿才收完, 这时照旧画刚才搜到的
  const [lastWord, setLastWord] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const { groups, rest } =
    loaded?.kind === "data" ? searchAll(loaded.data, lastWord) : { groups: [], rest: 0 };
  // 下次点进来又是新的一次, 会重新读
  const leave = () => input.current?.blur();
  return (
    <Combobox
      items={groups.flatMap(({ items }) => items)}
      query={query}
      hasResult={query.trim() !== "" && (loaded?.kind === "data" || loaded?.kind === "error")}
      autoHighlight="always"
      onQueryChange={(next) => {
        setQuery(next);
        if (next.trim() !== "") setLastWord(next);
        onType();
      }}
      onSelect={(item) => {
        setQuery("");
        leave();
        onOpen(item);
      }}
    >
      <ComboboxInput
        ref={input}
        variant="filled"
        placeholder={t("web.sidebar.search")}
        aria-label={t("web.sidebar.search")}
        onFocus={onFocus}
        onKeyDown={({ key }) => {
          if (key === "Escape") leave();
        }}
      />
      <ComboboxContent size="large">
        <ComboboxList>
          {groups.map(({ kind, items }) => (
            <ComboboxGroup key={kind} label={groupName(kind)}>
              {items.map((item) => (
                <ComboboxItem key={item.id} value={item}>
                  <Result item={item} />
                </ComboboxItem>
              ))}
            </ComboboxGroup>
          ))}
        </ComboboxList>
        {loaded?.kind === "error" ? (
          <SearchError error={loaded.error} />
        ) : (
          <ComboboxEmpty>{t("web.search.noResult")}</ComboboxEmpty>
        )}
        {rest > 0 && <ComboboxFooter>{t("web.search.rest", { count: rest })}</ComboboxFooter>}
      </ComboboxContent>
    </Combobox>
  );
}

/** 画侧栏的搜索, 选中就打开它的页面; base 是项目的地址 */
export function SidebarSearch({ base }: { base: string }) {
  const navigate = useNavigate();
  const search = useSearchData(`${base}/search`);
  return <SearchBox {...search} onOpen={(item) => navigate(`${base}${pathOf(item)}`)} />;
}
