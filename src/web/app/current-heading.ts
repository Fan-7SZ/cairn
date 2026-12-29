import { useEffect, useState } from "react";
import { useLocation } from "react-router";

// 目录要知道正看到哪一节

// 标题滚到离顶上这么近就算到了这一节, 点一条跳过去停在 28px
const REACHED = 40;

/** 找出正看到的一节, 还没到第一节时没有; hash 是刚跳到的标题 */
function currentHeading(headings: { id: string }[], hash: string): string | undefined {
  const { scrollHeight } = document.documentElement;
  const atEnd = window.scrollY + window.innerHeight >= scrollHeight - 1;
  const places = headings.map(({ id }) => ({
    id,
    top: document.getElementById(id)?.getBoundingClientRect().top ?? 0,
  }));
  if (atEnd) {
    // 到底以后, 最后几节滚不到顶上
    const jumped = places.find(({ id, top }) => `#${encodeURIComponent(id)}` === hash && top >= 0);
    if (jumped) return jumped.id;
    if (window.scrollY > 0) return places.at(-1)?.id;
  }
  return places.findLast(({ top }) => top <= REACHED)?.id;
}

/** 跟着滚动返回正看到的一节, 还没到第一节时没有; headings 从上往下排, 内容没变时要给同一个数组 */
export function useCurrentHeading(headings: { id: string }[]): string | undefined {
  const { hash } = useLocation();
  const [current, setCurrent] = useState<string>();
  useEffect(() => {
    const update = () => setCurrent(currentHeading(headings, hash));
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [headings, hash]);
  return current;
}
