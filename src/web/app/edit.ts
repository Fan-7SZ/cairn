import { useFetcher, useParams } from "react-router";
import type { CardWithEpic } from "#core/services/epics.ts";
import type { RelationKind } from "#core/services/related.ts";
import type { ChooseFile } from "./components/content-dialogs.tsx";
import type { PickableObject } from "./components/object-picker.tsx";
import { checkConnection } from "./connection.tsx";
import type { EditRequest, Owner } from "./edit-request.ts";
import { askWindow } from "./file-window.ts";
import { type Subject, useDialogSubmit } from "./submit.ts";

// 页面怎么改内容: 对象的页面在哪, 提交到哪, 怎么选文件

/** 返回一个对象的页面地址 */
export function useOwnerUrl(owner: Owner): string {
  const { project } = useParams();
  switch (owner.kind) {
    case "card":
      return `/${project}/cards/${owner.id}`;
    case "task":
      return `/${project}/tasks/${owner.id}`;
    case "version":
      return `/${project}/versions/${owner.id}`;
    case "project":
      return `/${project}/project`;
  }
}

/** 返回改内容的提交地址, 几个页面共用一个 */
export function useEditUrl(): string {
  return `/${useParams().project}/edit`;
}

/** 管改内容的一个弹框或一处原地改 */
export function useEditSubmit(subject?: Subject) {
  const { dialog, submit } = useDialogSubmit({ action: useEditUrl(), subject });
  return { control: dialog, submit: (request: EditRequest) => submit(request) };
}

/** 管打开弹框时才从 url 读的候选; load 去读, 连不上时返回 false */
function useCandidatesAt<Candidate>(url: string) {
  const fetcher = useFetcher<Candidate[]>();
  const load = async () => {
    const connected = await checkConnection();
    if (connected) await fetcher.load(url);
    return connected;
  };
  return { candidates: (fetcher.data ?? []) as Candidate[], load };
}

/** 管能给一个对象加成依赖或关联的卡片和 Task */
export function useCandidates(id: string, kind: RelationKind) {
  const query = new URLSearchParams({ for: id, kind });
  return useCandidatesAt<PickableObject>(`/${useParams().project}/objects?${query}`);
}

/** 管能加进分组的卡片 */
export function useEpicCandidates() {
  return useCandidatesAt<CardWithEpic>(`/${useParams().project}/epic-candidates`);
}

/** 返回弹出选文件窗口的函数, 窗口停在 owner 的文件夹; 中止算取消 */
export function useFileWindow(owner: Owner): ChooseFile {
  const { project } = useParams();
  return (signal) => askWindow(`/${project}/choose-file`, signal, owner);
}
