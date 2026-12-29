import type { ReactElement } from "react";
import { type Assignment, assigneeName, type CheckResult } from "#core/domain/assignee.ts";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "../ui/dropdown-menu.tsx";

/** 列出人能标的三种结果 */
const RESULTS: (CheckResult | null)[] = ["passed", "failed", null];

/** 画标核对结果的菜单, trigger 是点开它的按钮; assignment 是现在的标记, 是人标的就打勾 */
export function CheckResultMenu({
  trigger,
  assignment,
  onSelect,
}: {
  trigger: ReactElement;
  assignment: Assignment | null;
  onSelect: (result: CheckResult | null) => void;
}) {
  // 没有标记、标着 agent 的一项都不勾
  const current = assignment?.assignee === "user" ? String(assignment.result) : "";
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger render={trigger} />
      <DropdownMenuContent size="medium">
        <DropdownMenuRadioGroup
          value={current}
          onValueChange={(value) =>
            onSelect(RESULTS.find((each) => String(each) === value) ?? null)
          }
        >
          {RESULTS.map((result) => (
            <DropdownMenuRadioItem key={result} value={String(result)} closeOnClick>
              {assigneeName({ assignee: "user", result })}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
