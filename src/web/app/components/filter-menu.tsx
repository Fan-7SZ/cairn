import { ChevronDownIcon } from "lucide-react";
import type { Choice } from "../list-view.ts";
import { Badge } from "../ui/badge.tsx";
import { Button } from "../ui/button.tsx";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuTrigger,
} from "../ui/dropdown-menu.tsx";

/** 画一个筛选: 按钮上写选了几个, 点开能勾几个 */
export function FilterMenu({
  name,
  options,
  picked,
  onPick,
}: {
  name: string;
  options: Choice[];
  picked: string[];
  onPick: (value: string, on: boolean) => void;
}) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger
        disabled={options.length === 0}
        render={
          <Button variant="outline">
            {name}
            {picked.length > 0 && <Badge variant="secondary">{picked.length}</Badge>}
            <ChevronDownIcon />
          </Button>
        }
      />
      <DropdownMenuContent size="large">
        <DropdownMenuGroup>
          {options.map(({ value, label }) => (
            <DropdownMenuCheckboxItem
              key={value}
              checked={picked.includes(value)}
              onCheckedChange={(on) => onPick(value, on)}
            >
              {label}
            </DropdownMenuCheckboxItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
