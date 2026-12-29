// 浏览器的文本框里换行只有 \n, 文件里的可能是 \r\n

/** 换成文本框里的换行 */
export function toTextareaBreaks(text: string): string {
  return text.replace(/\r\n?/g, "\n");
}

/** 把文本框里的内容换回 file 的换行; file 里两种换行都有时用 \n */
export function toFileBreaks(text: string, file: string): string {
  const windows = file.includes("\r\n") && !/(?<!\r)\n/.test(file);
  return windows ? text.replaceAll("\n", "\r\n") : text;
}
