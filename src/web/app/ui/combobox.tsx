import { Combobox as ComboboxPrimitive } from "@base-ui/react/combobox";
import { clsx, cn } from "cn";
import { SearchIcon } from "lucide-react";
import { type ReactNode, useState } from "react";
import { popupClass, popupItemClass, popupLabelClass } from "./popup.ts";
import type { Unstyled } from "./props.ts";
import { Body, Caption } from "./text.tsx";

// 搜索后从结果里挑: ComboboxInput 写要搜的, 结果浮在下面的 ComboboxContent 里

/** 管搜索框里的字和挑中了哪个; items 是搜到的, 由外面按 query 算好, 和画出来的先后一样; hasResult 是现在能不能出结果, 默认写了字就出 */
export function Combobox<Item>({
  items,
  query,
  hasResult = query !== "",
  autoHighlight = true,
  onQueryChange,
  onSelect,
  children,
}: {
  items: Item[];
  query: string;
  hasResult?: boolean;
  /** true 是打字以后选中第一条, always 是一出结果就选中 */
  autoHighlight?: true | "always";
  onQueryChange: (query: string) => void;
  onSelect: (item: Item) => void;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <ComboboxPrimitive.Root<Item>
      items={items}
      filter={null}
      // 库里认 always, 只是这个组件的类型没写
      autoHighlight={autoHighlight as true}
      value={null}
      onValueChange={(item) => {
        if (item !== null) onSelect(item);
      }}
      inputValue={query}
      onInputValueChange={(value, { reason }) => {
        // 挑中、离开时组件会自己改搜索框里的字, 只认打字
        if (reason === "input-change") onQueryChange(value);
      }}
      open={open && hasResult}
      onOpenChange={setOpen}
    >
      {children}
    </ComboboxPrimitive.Root>
  );
}

type InputVariant = "outline" | "filled";

function inputClass(variant: InputVariant) {
  switch (variant) {
    case "outline":
      return "border-input dark:bg-input/30";
    case "filled":
      return "border-transparent bg-foreground/6 has-focus-visible:bg-background";
  }
}

/** 画带放大镜的搜索框, 放在侧栏里的写 filled, 没有边框 */
export function ComboboxInput({
  variant = "outline",
  ...props
}: Unstyled<ComboboxPrimitive.Input.Props> & { variant?: InputVariant }) {
  return (
    <ComboboxPrimitive.InputGroup
      data-slot="combobox-input"
      className={clsx(
        "flex h-8 w-full min-w-0 items-center gap-2 rounded-lg border px-2.5 transition-colors has-focus-visible:border-ring has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
        inputClass(variant),
      )}
    >
      <SearchIcon className="size-4 shrink-0 text-muted-foreground" />
      <ComboboxPrimitive.Input
        {...props}
        className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
      />
    </ComboboxPrimitive.InputGroup>
  );
}

type ContentSize = "medium" | "large";

function sizeClass(size: ContentSize) {
  switch (size) {
    case "medium":
      return "w-(--anchor-width)";
    case "large":
      return "max-h-[min(24rem,var(--available-height))] w-96";
  }
}

/** 画浮在搜索框下面的结果, 默认和搜索框一样宽, large 更宽; 太高时只有里面的 ComboboxList 滚动 */
export function ComboboxContent({
  size = "medium",
  children,
}: {
  size?: ContentSize;
  children: ReactNode;
}) {
  return (
    <ComboboxPrimitive.Portal>
      <ComboboxPrimitive.Positioner
        className="isolate z-50 outline-none"
        align="start"
        sideOffset={4}
      >
        <ComboboxPrimitive.Popup
          data-slot="combobox-content"
          data-size={size}
          className={cn(popupClass, "group/combobox flex flex-col p-1", sizeClass(size))}
        >
          {children}
        </ComboboxPrimitive.Popup>
      </ComboboxPrimitive.Positioner>
    </ComboboxPrimitive.Portal>
  );
}

/** 画一列结果, 里面放 ComboboxItem, 要分组的放 ComboboxGroup */
export function ComboboxList({ children }: { children: ReactNode }) {
  return (
    <ComboboxPrimitive.List className="min-h-0 overflow-y-auto">{children}</ComboboxPrimitive.List>
  );
}

/** 画一组结果和它的标题, 里面放 ComboboxItem */
export function ComboboxGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <ComboboxPrimitive.Group data-slot="combobox-group">
      <ComboboxPrimitive.GroupLabel className={popupLabelClass}>
        <Caption as="span" strong>
          {label}
        </Caption>
      </ComboboxPrimitive.GroupLabel>
      {children}
    </ComboboxPrimitive.Group>
  );
}

/** 画一条结果, 不能挑的写 disabled */
export function ComboboxItem(props: Unstyled<ComboboxPrimitive.Item.Props>) {
  return (
    <ComboboxPrimitive.Item
      data-slot="combobox-item"
      {...props}
      className={clsx(popupItemClass, "min-h-8 gap-2 data-highlighted:bg-accent")}
    />
  );
}

/** 画一条结果的名字, 太长就截断; hint 是下面的小字, 会折行 */
export function ComboboxItemText({ hint, children }: { hint?: string; children: ReactNode }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col *:first:truncate">
      <Body as="span">{children}</Body>
      {hint && (
        <Body as="span" size="small">
          {hint}
        </Body>
      )}
    </span>
  );
}

/** 画一条结果右边的灰字, 最多占一半宽, 太长就截断 */
export function ComboboxItemNote({ children }: { children: ReactNode }) {
  return (
    <span className="flex max-w-1/2 shrink-0 *:truncate">
      <Body as="span" tone="muted">
        {children}
      </Body>
    </span>
  );
}

/** 画什么都没搜到时的一句 */
export function ComboboxEmpty({ children }: { children: ReactNode }) {
  return (
    // 有结果时库照样留着外层的空标签, 间距写在里面
    <ComboboxPrimitive.Empty>
      <div className="p-1.5 group-data-[size=large]/combobox:py-3 group-data-[size=large]/combobox:text-center">
        <Body tone="muted">{children}</Body>
      </div>
    </ComboboxPrimitive.Empty>
  );
}

/** 画读不出来时的几行, 放在结果的位置, 太长就折行 */
export function ComboboxError({ children }: { children: ReactNode }) {
  return (
    <ComboboxPrimitive.Empty className="min-h-0 overflow-y-auto">
      <div className="flex flex-col gap-1 p-1.5 wrap-anywhere">{children}</div>
    </ComboboxPrimitive.Empty>
  );
}

/** 画结果最下面的一句, 和上面隔一条线 */
export function ComboboxFooter({ children }: { children: ReactNode }) {
  return (
    <div data-slot="combobox-footer" className="-mx-1 mt-1 border-t px-2.5 pt-2 pb-1">
      <Body tone="muted">{children}</Body>
    </div>
  );
}
