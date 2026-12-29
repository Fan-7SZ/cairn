/** 去掉一帧末尾的空行 */
export function trimFrame(frame: string): string {
  return frame.replace(/\n+$/, "");
}
