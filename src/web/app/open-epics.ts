import { useSearchParams } from "react-router";

// 项目页展开了哪些分组: 写在网址的 open 里, 后退、刷新都还在

const OPEN = "open";

/** 返回只展开一个分组的项目页地址, 打开后滚到它 */
export function epicUrl(base: string, id: string): string {
  return `${base}/project?${new URLSearchParams({ [OPEN]: id })}#${id}`;
}

/** 返回展开或收起一个分组以后的查询参数 */
export function withEpicOpen(params: URLSearchParams, id: string, open: boolean): URLSearchParams {
  const next = new URLSearchParams(params);
  next.delete(OPEN, id);
  if (open) next.append(OPEN, id);
  return next;
}

/** 管展开了哪些分组, 改的时候不进浏览器历史, 页面不滚动 */
export function useOpenEpics() {
  const [params, setParams] = useSearchParams();
  const setOpen = (id: string, open: boolean) =>
    setParams((now) => withEpicOpen(now, id, open), { replace: true, preventScrollReset: true });
  return { open: params.getAll(OPEN), setOpen };
}
