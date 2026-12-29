import { FileIcon, FileTextIcon, ImageIcon, type LucideIcon } from "lucide-react";
import type { CheckRecordRef } from "#core/services/check-records.ts";

// 本地文件在网页里用什么图标, 是不是图片, 在哪个地址打开

/** 取出小写的扩展名, 不带点 */
export function extension(name: string): string | undefined {
  return /\.([^./\\]+)$/.exec(name)?.[1]?.toLowerCase();
}

/** 返回网页能显示的图片的 Content-Type, 别的文件是 undefined */
export function imageType(name: string): string | undefined {
  switch (extension(name)) {
    case "png":
      return "image/png";
    case "jpg":
    case "jpeg":
      return "image/jpeg";
    case "gif":
      return "image/gif";
    case "svg":
      return "image/svg+xml";
    case "webp":
      return "image/webp";
    default:
      return undefined;
  }
}

/** 按扩展名选出本地文件的图标 */
export function fileIcon(name: string): LucideIcon {
  if (imageType(name)) return ImageIcon;
  return extension(name) === "md" ? FileTextIcon : FileIcon;
}

/** 拼出打开一份本地文件的地址, owner 是它所属页面的地址 */
export function docUrl(owner: string, path: string): string {
  return `${owner}/doc?${new URLSearchParams({ path })}`;
}

/** 拼出一份核对记录的地址, 合并进来的带上原来版本的编号: 两个版本里可能有同名的 */
export function checkUrl(owner: string, { file, from }: CheckRecordRef): string {
  const url = `${owner}/checks/${encodeURIComponent(file)}`;
  return from === undefined ? url : `${url}?${new URLSearchParams({ from })}`;
}

/** 拼出一张本地图片的地址, 浏览器从这里取它的内容 */
export function imageUrl(path: string): string {
  return `/image?${new URLSearchParams({ path })}`;
}
