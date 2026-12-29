// 写核对记录的页面提交什么

/** 描述添加一轮时提交的内容 */
export type AddCheckRequest = { text: string };

/** 描述编辑一轮时提交的内容, seen 是打开时文件里的 */
export type EditCheckRequest = { seen: string; text: string };
