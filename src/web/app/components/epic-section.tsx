import {
  EllipsisVerticalIcon,
  ListChecksIcon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react";
import { useRef, useState } from "react";
import type { CardWithEpic, EpicWithCards } from "#core/services/epics.ts";
import { t } from "#core/utils/i18n.ts";
import type { FilledEpicInfo } from "../edit-request.ts";
import { Button, IconButton } from "../ui/button.tsx";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../ui/dropdown-menu.tsx";
import { List, ListEmpty, ListGroup } from "../ui/list.tsx";
import {
  Section,
  SectionActions,
  SectionCount,
  SectionHeader,
  SectionTitle,
} from "../ui/section.tsx";
import type { Submission } from "./content-sections.tsx";
import { EpicCardsDialog, EpicInfoDialog, RemoveEpicDialog } from "./epic-dialogs.tsx";
import { CardItem } from "./work-item.tsx";

// 项目页的分组一整节

function EpicMenu({
  hasCards,
  onManage,
  onEdit,
  onRemove,
}: {
  hasCards: boolean;
  onManage: () => void;
  onEdit: () => void;
  onRemove: () => void;
}) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger
        render={
          <IconButton variant="ghost" aria-label={t("web.list.more")}>
            <EllipsisVerticalIcon />
          </IconButton>
        }
      />
      <DropdownMenuContent align="end">
        <DropdownMenuGroup>
          <DropdownMenuItem onClick={onManage}>
            <ListChecksIcon />
            {t("web.project.manageCards")}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={onEdit}>
            <PencilIcon />
            {t("web.list.edit")}
          </DropdownMenuItem>
          <DropdownMenuItem
            variant="destructive"
            reason={hasCards ? t("web.project.epicHasCards") : undefined}
            onClick={onRemove}
          >
            <Trash2Icon />
            {t("web.list.remove")}
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** 描述分组能做的事, 改的时候带上页面看到的那个分组 */
export type EpicEdit = {
  create: Submission<[filled: FilledEpicInfo]>;
  /** ids 是改完以后的全部编号 */
  manage: Submission<[seen: EpicWithCards, ids: string[]]> & {
    /** 弹框里能搜到的 */
    candidates: CardWithEpic[];
    /** 点了「管理卡片」, 弹框由外面打开 */
    onOpen: () => void;
  };
  modify: Submission<[seen: EpicWithCards, filled: FilledEpicInfo]>;
  remove: Submission<[id: string]>;
};

/** 画全部分组和它们的弹框; base 是项目的地址, open 是展开了的编号 */
export function EpicSection({
  base,
  epics,
  open,
  onOpenChange,
  edit: { create, manage, modify, remove },
}: {
  base: string;
  epics: EpicWithCards[];
  open: string[];
  onOpenChange: (id: string, open: boolean) => void;
  edit: EpicEdit;
}) {
  // 点了菜单时记下那个分组, 弹框关掉以后也留着, 不然收起的动画里内容会先没了
  const [chosen, setChosen] = useState<EpicWithCards>();
  const addButton = useRef<HTMLButtonElement>(null);
  const pick = (epic: EpicWithCards, { control }: EpicEdit["modify"] | EpicEdit["remove"]) => {
    setChosen(epic);
    control.onOpenChange(true);
  };
  // 提示过已更新, 才算看到了新的
  const seenOf = (epic: EpicWithCards, { control }: EpicEdit["manage"] | EpicEdit["modify"]) =>
    (control.changed && epics.find(({ id }) => id === epic.id)) || epic;
  return (
    <Section>
      <SectionHeader>
        <SectionTitle>{t("web.tree.epics")}</SectionTitle>
        {epics.length > 0 && <SectionCount>{epics.length}</SectionCount>}
        <SectionActions>
          <Button
            ref={addButton}
            variant="outline"
            size="sm"
            onClick={() => create.control.onOpenChange(true)}
          >
            <PlusIcon />
            {t("web.dialog.epicInfo.create")}
          </Button>
        </SectionActions>
      </SectionHeader>
      <List>
        {epics.length === 0 && <ListEmpty>{t("web.project.noEpics")}</ListEmpty>}
        {epics.map((epic) => {
          const { id, name, description, cards } = epic;
          return (
            <ListGroup
              key={id}
              id={id}
              name={`${id} ${name}`}
              detail={description}
              end={t("web.project.cards", { count: cards.length })}
              actions={
                <EpicMenu
                  hasCards={cards.length > 0}
                  onManage={() => {
                    setChosen(epic);
                    manage.onOpen();
                  }}
                  onEdit={() => pick(epic, modify)}
                  onRemove={() => pick(epic, remove)}
                />
              }
              open={open.includes(id)}
              onOpenChange={(next) => onOpenChange(id, next)}
            >
              {cards.length === 0 && <ListEmpty indented>{t("web.project.noCards")}</ListEmpty>}
              {cards.map((card) => (
                <CardItem
                  key={card.id}
                  indented
                  to={`${base}/cards/${card.id}`}
                  id={card.id}
                  title={card.title}
                  state={card.state}
                />
              ))}
            </ListGroup>
          );
        })}
      </List>
      <EpicInfoDialog control={create.control} onConfirm={create.onSubmit} />
      {chosen && (
        <>
          <EpicCardsDialog
            control={manage.control}
            epic={seenOf(chosen, manage)}
            candidates={manage.candidates}
            onConfirm={(ids) => manage.onSubmit(seenOf(chosen, manage), ids)}
          />
          <EpicInfoDialog
            control={modify.control}
            epic={chosen}
            onConfirm={(filled) => modify.onSubmit(seenOf(chosen, modify), filled)}
          />
          <RemoveEpicDialog
            control={{
              ...remove.control,
              finalFocus: () => (remove.control.done ? addButton.current : true),
            }}
            id={chosen.id}
            onConfirm={() => remove.onSubmit(chosen.id)}
          />
        </>
      )}
    </Section>
  );
}
