import type { FileChoice } from "./components/content-dialogs.tsx";
import { showDisconnected } from "./connection.tsx";

/** 请服务端弹出系统的选择窗口, 等到选好; signal 中止时窗口跟着关掉, 算取消 */
export async function askWindow(
  url: string,
  signal: AbortSignal,
  body?: unknown,
): Promise<FileChoice> {
  try {
    const response = await fetch(url, { method: "POST", body: JSON.stringify(body), signal });
    return response.ok ? await response.json() : { kind: "unavailable" };
  } catch {
    if (!signal.aborted) showDisconnected();
    return { kind: "canceled" };
  }
}
