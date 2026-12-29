import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import type { Unstyled } from "./props.ts";

// 徽章

const badgeVariants = cva(
  // 图标缩小以后线宽照旧是 1.33px; 放在会定图标大小的行里也照这里的大小
  "inline-flex h-5 w-fit shrink-0 items-center justify-center gap-1 rounded-full border px-2 text-xs font-medium whitespace-nowrap [&_svg]:size-3! [&_svg]:shrink-0 [&_svg]:stroke-[2.67px]",
  {
    variants: {
      variant: {
        // 分组标题的底色和它一样, 在那里改成描边
        secondary:
          "border-transparent bg-secondary text-secondary-foreground in-data-[slot=table-group-head]:border-border in-data-[slot=table-group-head]:bg-background",
        outline: "border-border text-foreground",
        "outline-muted": "border-border text-muted-foreground",
        default: "border-transparent bg-primary text-primary-foreground",
        "primary-soft": "border-primary-border bg-primary-muted text-primary-text",
        "success-soft": "border-success-border bg-success-muted text-success-text",
        warning: "border-transparent bg-warning text-warning-foreground",
        "warning-soft": "border-warning-border bg-warning-muted text-warning-text",
        "destructive-soft": "border-destructive-border bg-destructive-muted text-destructive-text",
        dropped: "border-dashed border-ring text-muted-foreground line-through",
      },
    },
  },
);

/** 描述徽章的画法 */
export type BadgeVariant = NonNullable<VariantProps<typeof badgeVariants>["variant"]>;

/** 画徽章, 图标直接写在文字前面 */
export function Badge({
  variant,
  ...props
}: Unstyled<ComponentProps<"span">> & { variant: BadgeVariant }) {
  return <span data-slot="badge" {...props} className={badgeVariants({ variant })} />;
}
