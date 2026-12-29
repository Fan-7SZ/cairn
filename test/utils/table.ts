// 从画好的网页表格里取每一格第几个收、占几列

/** 按行列出每一格第几个收, 一直在的写 - */
export function hideSteps(markup: string): string[][] {
  const rows = markup.split("<tr").slice(1);
  return rows.map((row) =>
    [...row.matchAll(/<t[hd]\b[^>]*>/g)].map(([tag]) => tag.match(/data-hide="(\d)"/)?.[1] ?? "-"),
  );
}

/** 列出跨列的格子各占几列 */
export function columnSpans(markup: string): string[] {
  return [...markup.matchAll(/colSpan="(\d+)"/g)].map(([, span = ""]) => span);
}
