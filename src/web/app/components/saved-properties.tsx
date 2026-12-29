import type { ObjectBrief, RelationKind, RelationOwner } from "#core/services/related.ts";
import { useCandidates, useEditSubmit } from "../edit.ts";
import { type EpicOption, EpicProperty, RelationProperty } from "./relation-properties.tsx";

// 右侧能改的属性, 改了就存进库

/** 画卡片的分组 */
export function SavedEpic({
  card,
  epic,
  epics,
}: {
  card: string;
  epic: EpicOption | null;
  epics: EpicOption[];
}) {
  const { control, submit } = useEditSubmit();
  const seen = epic?.id ?? null;
  return (
    <EpicProperty
      epic={epic}
      epics={epics}
      control={control}
      onConfirm={(chosen) => submit({ what: "epic", card, seen, epic: chosen })}
    />
  );
}

/** 画卡片、Task 的依赖或关联 */
export function SavedRelation({
  owner,
  kind,
  related,
}: {
  owner: RelationOwner;
  kind: RelationKind;
  related: ObjectBrief[];
}) {
  const { control, submit } = useEditSubmit();
  const { candidates, load } = useCandidates(owner.id, kind);
  const seen = related.map(({ id }) => id);
  return (
    <RelationProperty
      kind={kind}
      related={related}
      objects={candidates}
      control={control}
      onEdit={async () => {
        if (await load()) control.onOpenChange(true);
      }}
      onConfirm={(ids) => submit({ what: "related", owner, kind, seen, ids })}
    />
  );
}
