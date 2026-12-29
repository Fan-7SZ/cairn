/** 去掉改样子的属性: 样子只在 ui/ 里定 */
export type Unstyled<Props> = Omit<Props, "className" | "style">;
