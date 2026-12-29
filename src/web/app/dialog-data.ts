import { pageErrorReason } from "./components/error-page.tsx";
import { showNotDone } from "./components/toasts.tsx";
import { checkConnection } from "./connection.tsx";
import type { PageError } from "./page-error.ts";

/** 打开弹框之前读它要的数据; 连不上、读不出来时出一行原因, 返回 undefined */
export async function readForDialog<Data>(url: string): Promise<Data | undefined> {
  if (!(await checkConnection())) return undefined;
  const response = await fetch(url);
  if (!response.ok) {
    showNotDone(pageErrorReason((await response.json()) as PageError));
    return undefined;
  }
  return (await response.json()) as Data;
}
