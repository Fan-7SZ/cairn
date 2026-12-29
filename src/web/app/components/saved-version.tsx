import type { GateItem } from "#core/domain/gates.ts";
import type { VersionType } from "#core/domain/version.ts";
import { useEditUrl } from "../edit.ts";
import type { EditRequest, FilledCheckpoint } from "../edit-request.ts";
import { useValueSubmit } from "../submit.ts";
import { CheckpointBox, CheckpointSection } from "./checkpoint-section.tsx";
import { useSectionEdit, useTextEdit } from "./saved-content.tsx";
import { BuildProperty, GitTagProperty, VersionTypeProperty } from "./version-properties.tsx";

// 只有版本有的内容, 改了就存

/** 画版本的类型 */
export function SavedVersionType({
  version,
  type,
  hasStory,
}: {
  version: string;
  type: VersionType;
  hasStory: boolean;
}) {
  const { value, onChange } = useValueSubmit(
    type,
    (next): EditRequest => ({ what: "versionType", version, seen: type, type: next }),
    { action: useEditUrl() },
  );
  return <VersionTypeProperty type={value} hasStory={hasStory} onSelect={onChange} />;
}

/** 管构建号、git 标签的保存, 确认、发布之后也能改 */
function useRecordEdit(version: string, field: "build" | "tag", value: string) {
  const target = { kind: "version", id: version, field } as const;
  return useTextEdit({ target, value });
}

/** 画构建号 */
export function SavedBuild({ version, build }: { version: string; build: string }) {
  return <BuildProperty build={build} edit={useRecordEdit(version, "build", build)} />;
}

/** 画 git 标签 */
export function SavedGitTag({ version, tag }: { version: string; tag: string }) {
  return <GitTagProperty tag={tag} edit={useRecordEdit(version, "tag", tag)} />;
}

/** 画一个能勾的检查点, 各自提交, 连着勾几项不会丢 */
function SavedCheckpointBox({ version, gate }: { version: string; gate: GateItem }) {
  const { value: check, onChange } = useValueSubmit(
    gate.check,
    (next): EditRequest => ({ what: "checkpoint", version, seen: gate, check: next }),
    { action: useEditUrl() },
  );
  return <CheckpointBox gate={{ ...gate, check }} onCheck={onChange} />;
}

/** 画版本的检查点, lock 是不能改的原因 */
export function SavedCheckpoints({
  version,
  gates,
  lock,
}: {
  version: string;
  gates: GateItem[];
  lock?: string;
}) {
  const { items, edit } = useSectionEdit<GateItem, GateItem, FilledCheckpoint>({
    owner: { kind: "version", id: version },
    subject: "content",
    shown: gates,
    seen: gates,
    can: lock === undefined ? "all" : "none",
    requestOf: (edit) => ({ what: "checkpoints", version, edit }),
  });
  return (
    <CheckpointSection gates={items} edit={edit} lock={lock}>
      {lock === undefined
        ? (gate) => <SavedCheckpointBox version={version} gate={gate} />
        : undefined}
    </CheckpointSection>
  );
}
