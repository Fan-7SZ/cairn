import type { EpicWithCards } from "#core/services/epics.ts";
import { t } from "#core/utils/i18n.ts";
import { useEditUrl, useEpicCandidates } from "../edit.ts";
import type { EditRequest } from "../edit-request.ts";
import { useOpenEpics } from "../open-epics.ts";
import { useDialogSubmit } from "../submit.ts";
import { EpicSection } from "./epic-section.tsx";
import { showDone } from "./toasts.tsx";

/** 画项目的分组, 新建、改、删了就存进库; base 是项目的地址 */
export function SavedEpics({ base, epics }: { base: string; epics: EpicWithCards[] }) {
  const { open, setOpen } = useOpenEpics();
  const action = useEditUrl();
  const create = useDialogSubmit<{ id: string }, never>({
    action,
    onDone: ({ id }) => showDone(t("web.toast.created", { id })),
  });
  const manage = useDialogSubmit({ action });
  const { candidates, load } = useEpicCandidates();
  const modify = useDialogSubmit({ action });
  const remove = useDialogSubmit<{ id: string }, string[]>({
    action,
    // 只比有没有卡片, 变了就是有了
    notAllowed: () => t("web.project.epicHasCards"),
    onDone: ({ id }) => showDone(t("web.toast.removed", { id })),
  });
  return (
    <EpicSection
      base={base}
      epics={epics}
      open={open}
      onOpenChange={setOpen}
      edit={{
        create: {
          control: create.dialog,
          onSubmit: (filled) => create.submit({ what: "newEpic", filled } satisfies EditRequest),
        },
        manage: {
          control: manage.dialog,
          candidates,
          onOpen: async () => {
            if (await load()) manage.dialog.onOpenChange(true);
          },
          onSubmit: ({ id, cards }, ids) =>
            manage.submit({
              what: "epicCards",
              epic: id,
              seen: cards.map((card) => card.id),
              ids,
            } satisfies EditRequest),
        },
        modify: {
          control: modify.dialog,
          onSubmit: ({ id, name, description }, filled) =>
            modify.submit({
              what: "epicInfo",
              epic: id,
              seen: { name, description },
              filled,
            } satisfies EditRequest),
        },
        remove: {
          control: remove.dialog,
          onSubmit: (id) => remove.submit({ what: "removeEpic", epic: id } satisfies EditRequest),
        },
      }}
    />
  );
}
