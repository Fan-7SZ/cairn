import { CARD_TYPES, type CardType, cardTypeName } from "#core/domain/card.ts";
import { currentLanguage } from "#core/utils/i18n.ts";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger } from "../ui/select.tsx";

/** 画选类型的下拉, 没选是 null; 不放在 Field 里时用 label 起名 */
export function CardTypeSelect({
  value,
  onValueChange,
  label,
}: {
  value: CardType | null;
  onValueChange: (type: CardType | null) => void;
  label?: string;
}) {
  const types = CARD_TYPES.map((type) => ({
    value: type,
    label: cardTypeName(type, currentLanguage()),
  }));
  return (
    <Select items={types} value={value} onValueChange={onValueChange}>
      <SelectTrigger aria-label={label} />
      <SelectContent>
        <SelectGroup>
          {types.map((type) => (
            <SelectItem key={type.value} value={type.value}>
              {type.label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}
