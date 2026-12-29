import { readFileSync } from "node:fs";
import type { LoaderFunctionArgs } from "react-router";
import { readDoc } from "../doc.server.ts";
import { imageType } from "../files.ts";

/** 返回一张本地图片的内容, 不是图片、不存在时是 404 */
export function loader({ request }: LoaderFunctionArgs): Response {
  const path = new URL(request.url).searchParams.get("path") ?? "";
  if (readDoc(path).kind !== "image") return new Response(null, { status: 404 });
  return new Response(readFileSync(path), {
    headers: {
      "Content-Type": imageType(path) as string,
      // svg 单独打开时, 里面的脚本不执行
      "Content-Security-Policy": "sandbox",
      "X-Content-Type-Options": "nosniff",
      // 别的网站引用不了
      "Cross-Origin-Resource-Policy": "same-origin",
      "Cache-Control": "no-store",
    },
  });
}
