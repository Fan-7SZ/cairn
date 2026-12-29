import { homedir } from "node:os";
import type { ActionFunctionArgs } from "react-router";
import { saveInboxWidth, savePreviewWidth, saveSidebarCollapsed } from "#core/services/web.ts";
import type { LayoutRequest } from "../saved-layout.ts";

/** 存下提交来的一项 */
export async function action({ request }: ActionFunctionArgs) {
  const layout: LayoutRequest = await request.json();
  switch (layout.what) {
    case "sidebar":
      saveSidebarCollapsed(homedir(), layout.collapsed);
      break;
    case "preview":
      savePreviewWidth(homedir(), layout.width);
      break;
    case "inbox":
      saveInboxWidth(homedir(), layout.width);
      break;
  }
  return null;
}
