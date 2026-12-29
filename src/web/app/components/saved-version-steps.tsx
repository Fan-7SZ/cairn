import { useRef } from "react";
import { useNavigate, useParams } from "react-router";
import type { VersionType } from "#core/domain/version.ts";
import type { Seen } from "#core/services/unchanged.ts";
import type { MergeOption, MergeResult } from "#core/services/versions.ts";
import { t } from "#core/utils/i18n.ts";
import { useStepDialog, useStepSubmit } from "../submit.ts";
import type { VersionRequest } from "../version-request.ts";
import { StartCheckDialog } from "./start-check-dialog.tsx";
import { showDone } from "./toasts.tsx";
import {
  VersionActions,
  type VersionStep,
  type VersionView,
  versionNotAllowed,
  versionNotDone,
} from "./version-actions.tsx";
import {
  asksBeforeUnverify,
  asksBeforeVerify,
  MergeVersionDialog,
  ReleaseVersionDialog,
  RemoveVersionDialog,
  UnverifyVersionDialog,
  type VerifiedSeen,
  VerifyVersionDialog,
  versionChangedText,
} from "./version-step-dialogs.tsx";

// 推进、合并、删除版本, 标核对的结果, 点了就写进库

/** 描述要推进的一个版本 */
type SteppedVersion = {
  id: string;
  type: VersionType;
  /** 上一个版本号, 没发布过、还没确认是 null */
  previous: string | null;
  /** 能并进哪些版本, 收不进去的也在里面 */
  mergeOptions: MergeOption[];
  seen: Seen;
};

/** 取出写原因要用的两样 */
function named({ id, mergeOptions }: SteppedVersion) {
  return { id, hasOthers: mergeOptions.length > 0 };
}

/** 管不弹框、点了就执行的一步 */
function useVersionStep(version: SteppedVersion, step: VersionStep, onDone?: () => void) {
  // 出结果时页面已经换成最新的, 要和提交时的比
  const before = useRef(version.seen);
  const submit = useStepSubmit<unknown, Seen>({
    notAllowed: (now) => versionNotDone(named(version), step, before.current, now),
    onDone,
  });
  return (request: VersionRequest) => {
    before.current = request.seen;
    return submit(request);
  };
}

/** 管一种弹框的开关和提交, 已经不能做这一步时关掉 */
function useVersionDialog<Value>(
  version: SteppedVersion,
  step: VersionStep,
  onDone?: (value: Value) => void,
) {
  return useStepDialog<SteppedVersion, Value, Seen>(version, {
    notAllowed: (now) => versionNotAllowed(named(version), step, now),
    onDone,
  });
}

/** 画版本页头上的按钮; 已发布的也要留在页面上, 不然提示出不来 */
export function SavedVersionActions(version: SteppedVersion) {
  const { id, mergeOptions, seen } = version;
  const { project } = useParams();
  const navigate = useNavigate();
  const startCheck = useVersionDialog(version, "check");
  const submitCheck = useVersionStep(version, "check");
  const showVerified = () => showDone(t("web.toast.verified", { id }));
  const showUnverified = () => showDone(t("web.toast.unverified", { id }));
  const verify = useVersionStep(version, "verify", showVerified);
  const verifyAnyway = useVersionDialog(version, "verify", showVerified);
  const unverify = useVersionStep(version, "unverify", showUnverified);
  const unverifyAnyway = useVersionDialog(version, "unverify", showUnverified);
  const release = useVersionDialog<string>(version, "release", (number) =>
    showDone(t("web.toast.released", { id, number })),
  );
  // 合并、删除以后马上换页, 中间不等别的, 不然自动更新会先把这一页换成错误页
  const merge = useVersionDialog<MergeResult>(version, "merge", ({ into }) => {
    navigate(`/${project}/versions/${into}`);
    showDone(t("web.toast.merged", { id, into }));
  });
  const remove = useVersionDialog(version, "remove", () => {
    navigate(`/${project}/project`);
    showDone(t("web.toast.removed", { id }));
  });
  const onStep = (step: VersionStep) => {
    switch (step) {
      case "check":
        return startCheck.open();
      case "verify":
        return asksBeforeVerify(seen.assignment)
          ? verifyAnyway.open()
          : verify({ what: "verify", seen });
      case "unverify":
        return asksBeforeUnverify(seen.assignment)
          ? unverifyAnyway.open()
          : unverify({ what: "unverify", seen });
      case "release":
        return release.open();
      case "merge":
        return merge.open();
      case "remove":
        return remove.open();
    }
  };
  return (
    <>
      <VersionActions
        // 三种对象共用 Seen, 版本的一定带着卡片
        view={seen as VersionView}
        hasOthers={mergeOptions.length > 0}
        onStep={onStep}
        onCheck={(result) => submitCheck({ what: "check", seen, result })}
      />
      <StartCheckDialog
        control={startCheck.control}
        id={id}
        command={`/cairn-version-check ${id}`}
        warning={versionChangedText(startCheck.control, startCheck.before.seen)}
        onStart={() =>
          startCheck.submit({
            what: "check",
            seen: startCheck.shown.seen,
            result: null,
          } satisfies VersionRequest)
        }
      />
      <VerifyVersionDialog
        control={verifyAnyway.control}
        id={id}
        assignment={verifyAnyway.shown.seen.assignment}
        before={verifyAnyway.before.seen}
        onConfirm={() =>
          verifyAnyway.submit({
            what: "verify",
            seen: verifyAnyway.shown.seen,
          } satisfies VersionRequest)
        }
      />
      <UnverifyVersionDialog
        control={unverifyAnyway.control}
        id={id}
        assignment={unverifyAnyway.shown.seen.assignment}
        before={unverifyAnyway.before.seen}
        onConfirm={() =>
          unverifyAnyway.submit({
            what: "unverify",
            seen: unverifyAnyway.shown.seen,
          } satisfies VersionRequest)
        }
      />
      <ReleaseVersionDialog
        control={release.control}
        id={id}
        type={release.shown.type}
        previous={release.shown.previous}
        // 已确认的才能点发布, 一定带着版本号这几样
        seen={release.shown.seen as VerifiedSeen}
        before={release.before.seen}
        onConfirm={(filled) =>
          release.submit({
            what: "release",
            seen: release.shown.seen,
            ...filled,
          } satisfies VersionRequest)
        }
      />
      <MergeVersionDialog
        control={merge.control}
        id={id}
        assignment={merge.shown.seen.assignment}
        before={merge.before.seen}
        // 目标版本的样子不参与比对, 一直用最新的
        options={mergeOptions}
        onConfirm={(into) =>
          merge.submit({
            what: "merge",
            seen: merge.shown.seen,
            into,
          } satisfies VersionRequest)
        }
      />
      <RemoveVersionDialog
        control={remove.control}
        id={id}
        before={remove.before.seen}
        onConfirm={() =>
          remove.submit({
            what: "remove",
            seen: remove.shown.seen,
          } satisfies VersionRequest)
        }
      />
    </>
  );
}
