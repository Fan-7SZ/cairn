import { clsx } from "cn";
import { CircleCheckIcon, OctagonXIcon, XIcon } from "lucide-react";
import { Toaster as Sonner } from "sonner";
import { t } from "#core/utils/i18n.ts";
import { buttonVariants } from "./button.tsx";

// 页面右下角的提示: toast.success 是成功, toast.error 是没做成, 直接调 toast 是横幅

export { toast } from "sonner";

/** 补上 sonner 对键盘的两处缺漏; 返回停下来的函数 */
function fixKeyboard(section: HTMLElement | null) {
  if (section === null) return;
  const observer = new MutationObserver(() => {
    for (const item of section.querySelectorAll<HTMLElement>("[data-sonner-toast]")) {
      // 只停在里面的按钮上, 不停在整条提示上
      item.tabIndex = -1;
      const focused = document.activeElement;
      // 提示收起前先让焦点离开, sonner 才会把它还给原来的地方
      if (
        item.dataset.removed === "true" &&
        focused instanceof HTMLElement &&
        item.contains(focused)
      ) {
        focused.blur();
      }
    }
  });
  observer.observe(section, { childList: true, subtree: true, attributeFilter: ["data-removed"] });
  return () => observer.disconnect();
}

/** 画放提示的地方, 整个页面放一个 */
export function Toaster() {
  return (
    <Sonner
      ref={fixKeyboard}
      position="bottom-right"
      // 默认只显示最新的 3 条, 横幅会被后来的提示挤掉
      visibleToasts={Number.POSITIVE_INFINITY}
      // 收起时后面的一条会被盖住, 横幅就看不到了
      expand
      duration={4000}
      // sonner 自带的字体不在 @layer 里, 要盖过去
      className="font-sans!"
      icons={{
        success: <CircleCheckIcon className="size-4 text-success" />,
        error: <OctagonXIcon className="size-4 text-destructive" />,
        close: <XIcon className="size-3.5 stroke-[2.29px]" />,
      }}
      toastOptions={{
        unstyled: true,
        closeButtonAriaLabel: t("web.sonner.close"),
        classNames: {
          toast:
            // 横幅没有 data-type: 叉在右上角, 离边近一点
            "group/toast flex w-89 items-center gap-2.5 rounded-lg border bg-popover p-4 text-popover-foreground shadow-lg not-data-type:items-start not-data-type:pt-2 not-data-type:pr-2",
          icon: "shrink-0",
          content: "flex min-w-0 flex-1 flex-col gap-0.5 group-not-data-type/toast:pt-2",
          title: "text-sm font-medium",
          // 用例拒绝时几条原因各占一行; 不让命令把这一行撑高
          description:
            "text-sm whitespace-pre-line text-muted-foreground [&_code]:leading-none [&_code]:text-popover-foreground",
          actionButton: buttonVariants({ variant: "outline", size: "sm" }),
          // 源码里叉写在最前面
          closeButton: clsx(buttonVariants({ variant: "ghost", size: "icon-sm" }), "order-last"),
        },
      }}
    />
  );
}
