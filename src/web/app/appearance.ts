import { useEffect } from "react";
import type { Appearance } from "#core/store/schemas/web.ts";

// 深浅色: html 上有 dark 这个类就是深色

const SYSTEM_DARK = "(prefers-color-scheme: dark)";

/** 跟随系统时放在 head 最前面的脚本, 在画出页面之前定好深浅色 */
export const SYSTEM_SCRIPT = `document.documentElement.classList.toggle("dark", matchMedia("${SYSTEM_DARK}").matches)`;

/** 按外观换深浅色, 跟随系统时系统一变就跟着换 */
export function useAppearance(appearance: Appearance): void {
  useEffect(() => {
    const system = matchMedia(SYSTEM_DARK);
    const apply = () => {
      const dark = appearance === "system" ? system.matches : appearance === "dark";
      document.documentElement.classList.toggle("dark", dark);
    };
    apply();
    system.addEventListener("change", apply);
    return () => system.removeEventListener("change", apply);
  }, [appearance]);
}
