import { PencilIcon } from "lucide-react";
import { useState } from "react";
import {
  fitsType,
  VERSION_TYPES,
  type VersionType,
  versionTypeName,
} from "#core/domain/version.ts";
import { t } from "#core/utils/i18n.ts";
import { Button, IconButton } from "../ui/button.tsx";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "../ui/dropdown-menu.tsx";
import { Field, FieldLabel } from "../ui/field.tsx";
import { Input } from "../ui/input.tsx";
import {
  Popover,
  PopoverBody,
  PopoverClose,
  PopoverContent,
  PopoverFooter,
  PopoverTrigger,
} from "../ui/popover.tsx";
import { PropertyEmpty, PropertyItem, PropertyLine, PropertyText } from "../ui/property-list.tsx";
import { type Edit, EditAlerts } from "./inline-edit.tsx";

// 版本右侧的类型、版本号、发布日期、进度、构建号、git 标签

/** 画版本的类型, 点铅笔换一种; hasStory 是版本里有 Story, 不能换成修复 */
export function VersionTypeProperty({
  type,
  hasStory,
  onSelect,
}: {
  type: VersionType;
  hasStory: boolean;
  onSelect: (type: VersionType) => void;
}) {
  return (
    <PropertyItem
      name={t("web.property.type")}
      action={
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger
            render={
              <IconButton variant="ghost" aria-label={t("web.dialog.record.type")}>
                <PencilIcon />
              </IconButton>
            }
          />
          <DropdownMenuContent size="medium">
            <DropdownMenuRadioGroup value={type} onValueChange={onSelect}>
              {VERSION_TYPES.toReversed().map((each) => (
                <DropdownMenuRadioItem
                  key={each}
                  value={each}
                  reason={
                    hasStory && !fitsType("story", each)
                      ? t("web.dialog.pick.storyNotInPatch")
                      : undefined
                  }
                  closeOnClick
                >
                  {versionTypeName(each)}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      }
    >
      <PropertyText>{versionTypeName(type)}</PropertyText>
    </PropertyItem>
  );
}

/** 画版本号, 没发布的是 null */
export function VersionNumberProperty({ number }: { number: string | null }) {
  return (
    <PropertyItem name={t("web.property.versionNumber")}>
      {number === null ? (
        <PropertyEmpty>{t("web.property.numberOnRelease")}</PropertyEmpty>
      ) : (
        <PropertyText>{number}</PropertyText>
      )}
    </PropertyItem>
  );
}

/** 画发布日期, at 是发布的时间 */
export function ReleaseDateProperty({ at }: { at: string }) {
  return (
    <PropertyItem name={t("web.property.releaseDate")}>
      {/* 瑞典的写法正好是 2026-10-19 */}
      <PropertyText>{new Date(at).toLocaleDateString("sv-SE")}</PropertyText>
    </PropertyItem>
  );
}

/** 画有几张卡片已结束 */
export function ProgressProperty({ ended, total }: { ended: number; total: number }) {
  return (
    <PropertyItem name={t("web.property.progress")}>
      {total === 0 ? (
        <PropertyEmpty>{t("web.project.noCards")}</PropertyEmpty>
      ) : (
        <PropertyText>{t("web.project.ended", { ended, total })}</PropertyText>
      )}
    </PropertyItem>
  );
}

type RecordProps = {
  name: string;
  /** 没填是空串 */
  value: string;
  edit: Edit;
};

function RecordForm({ name, value: old, edit: { control, onSave } }: RecordProps) {
  const [value, setValue] = useState(old);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onSave(value);
      }}
    >
      <PopoverBody>
        <Field>
          <FieldLabel>{name}</FieldLabel>
          <Input value={value} onValueChange={setValue} />
        </Field>
        <EditAlerts control={control} />
        <PopoverFooter>
          <PopoverClose
            render={
              <Button variant="outline" size="sm">
                {t("web.dialog.cancel")}
              </Button>
            }
          />
          <Button size="sm" type="submit">
            {t("web.dialog.save")}
          </Button>
        </PopoverFooter>
      </PopoverBody>
    </form>
  );
}

/** 画构建号或标签, 和点铅笔弹出来改它的小框; editLabel 是铅笔的名称 */
function RecordProperty({ editLabel, ...props }: RecordProps & { editLabel: string }) {
  const { name, value, edit } = props;
  return (
    <PropertyItem
      name={name}
      action={
        <Popover open={edit.control.open} onOpenChange={edit.control.onOpenChange}>
          <PopoverTrigger
            render={
              <IconButton variant="ghost" aria-label={editLabel}>
                <PencilIcon />
              </IconButton>
            }
          />
          <PopoverContent aria-label={editLabel}>
            <RecordForm {...props} />
          </PopoverContent>
        </Popover>
      }
    >
      {value === "" ? (
        <PropertyEmpty>{t("web.property.none")}</PropertyEmpty>
      ) : (
        <PropertyLine>{value}</PropertyLine>
      )}
    </PropertyItem>
  );
}

/** 画构建号, 没填是空串 */
export function BuildProperty({ build, edit }: { build: string; edit: Edit }) {
  return (
    <RecordProperty
      name={t("web.property.build")}
      editLabel={t("web.dialog.record.build")}
      value={build}
      edit={edit}
    />
  );
}

/** 画 git 标签, 没填是空串 */
export function GitTagProperty({ tag, edit }: { tag: string; edit: Edit }) {
  return (
    <RecordProperty
      name={t("web.property.gitTag")}
      editLabel={t("web.dialog.record.gitTag")}
      value={tag}
      edit={edit}
    />
  );
}
