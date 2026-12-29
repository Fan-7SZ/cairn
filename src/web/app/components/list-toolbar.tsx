import { t } from "#core/utils/i18n.ts";
import {
  type ChangeView,
  isFiltered,
  type ListShape,
  type ListView,
  optionsOf,
  toggled,
  withEnded,
  withoutFilters,
} from "../list-view.ts";
import { Button } from "../ui/button.tsx";
import { Checkbox } from "../ui/checkbox.tsx";
import { PageToolbar } from "../ui/page.tsx";
import { ToggleGroup, ToggleGroupItem } from "../ui/toggle-group.tsx";
import { FilterMenu } from "./filter-menu.tsx";

/** 画清掉全部筛选的按钮 */
export function ClearFilters({ onClick }: { onClick: () => void }) {
  return (
    <Button variant="link" onClick={onClick}>
      {t("web.lists.clearFilters")}
    </Button>
  );
}

/** 画标题下面的一排: 排法、筛选、显示已结束; rows 是筛选之前的行 */
export function ListToolbar<Row>({
  shape,
  rows,
  view,
  onChange,
}: {
  shape: ListShape<Row>;
  rows: Row[];
  view: ListView;
  onChange: ChangeView;
}) {
  return (
    <PageToolbar>
      <ToggleGroup
        label={t("web.lists.groupBy")}
        value={view.by}
        onValueChange={(by) => onChange((now) => ({ ...now, by }))}
      >
        {shape.groupings.map(({ name, field }) => (
          <ToggleGroupItem key={field.key} value={field.key}>
            {name}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {shape.filters.map((field) => {
        const picked = view.picked[field.key] ?? [];
        return (
          <FilterMenu
            key={field.key}
            name={field.name}
            options={optionsOf(field, rows, view)}
            picked={picked}
            onPick={(value, on) =>
              onChange((now) => ({
                ...now,
                picked: {
                  ...now.picked,
                  [field.key]: toggled(now.picked[field.key] ?? [], value, on),
                },
              }))
            }
          />
        );
      })}
      <Checkbox
        checked={view.ended}
        onCheckedChange={(ended) => onChange((now) => withEnded(now, shape, ended))}
      >
        {t("web.lists.showEnded")}
      </Checkbox>
      {isFiltered(view) && <ClearFilters onClick={() => onChange(withoutFilters)} />}
    </PageToolbar>
  );
}
