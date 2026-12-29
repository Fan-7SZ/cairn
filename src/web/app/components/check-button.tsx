import type { Assignment, CheckResult } from "#core/domain/assignee.ts";
import { t } from "#core/utils/i18n.ts";
import { Button } from "../ui/button.tsx";
import { CheckResultMenu } from "./check-result-menu.tsx";

// 页头上核对的按钮, 卡片、Task、版本共用

/** 决定核对的按钮写哪一种, 它和完成哪个是主按钮; assignment 是现在的标记, 没标过是 null */
export function checkStage(assignment: Assignment | null): {
  button: "start" | "submit";
  primary: "check" | "finish";
} {
  // 没带结果的标记就是有人在核
  const checking = assignment !== null && assignment.result === null;
  return {
    button: checking ? "submit" : "start",
    primary: assignment?.result === "passed" ? "finish" : "check",
  };
}

/** 画核对的按钮: 点「开始核对」调 onStart, 点「提交核对结果」打开选结果的菜单 */
export function CheckButton({
  assignment,
  variant,
  disabled = false,
  onStart,
  onSubmit,
}: {
  assignment: Assignment | null;
  variant: "default" | "outline";
  disabled?: boolean;
  onStart: () => void;
  onSubmit: (result: CheckResult | null) => void;
}) {
  switch (checkStage(assignment).button) {
    case "start":
      return (
        <Button variant={variant} disabled={disabled} onClick={onStart}>
          {t("web.step.startCheck")}
        </Button>
      );
    case "submit":
      return (
        <CheckResultMenu
          trigger={
            <Button variant={variant} disabled={disabled}>
              {t("web.step.submitCheck")}
            </Button>
          }
          assignment={assignment}
          onSelect={onSubmit}
        />
      );
  }
}
