import { clsx } from "cn";
import { Children, isValidElement, type ReactNode, type Ref, useLayoutEffect, useRef } from "react";
import type { GroupImperativeHandle } from "react-resizable-panels";
import { currentLanguage } from "#core/utils/i18n.ts";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "./resizable.tsx";
import { SidebarProvider } from "./sidebar.tsx";
import { ExpandButton, ExpandButtonContext } from "./sidebar-parts.tsx";
import { Title } from "./text.tsx";

// 页面的外框: 左边侧栏、右边正文, 正文分成两栏的, 和没有内容可看时居中的一块

/** 把几块左右排开 */
export function PageFrame({ children }: { children: ReactNode }) {
  return <div className="flex">{children}</div>;
}

/** 把侧栏和正文左右排开, 侧栏能收起 */
export function PageFrameWithSidebar({
  sidebarOpen,
  onSidebarOpenChange,
  children,
}: {
  sidebarOpen: boolean;
  onSidebarOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  return (
    <SidebarProvider open={sidebarOpen} onOpenChange={onSidebarOpenChange}>
      <ExpandButtonContext value={true}>{children}</ExpandButtonContext>
    </SidebarProvider>
  );
}

/** 画正文区, 页头和各个分区从上往下排 */
export function Page({ children }: { children: ReactNode }) {
  return <main className="flex min-w-0 flex-1 flex-col gap-8 px-10 pt-7 pb-12">{children}</main>;
}

/** 画页头下面紧接着就是内容的一份记录 */
export function PageArticle({ children }: { children: ReactNode }) {
  return <article className="flex flex-col gap-3">{children}</article>;
}

/** 画写一整份文字的正文区, 固定占满一屏, 右边一列再长也不跟着滚; 从上往下放页头、PageFormText */
export function PageForm({ onSubmit, children }: { onSubmit: () => void; children: ReactNode }) {
  return (
    <main className="sticky top-0 h-dvh min-w-0 flex-1 px-10 pt-7 pb-12">
      <form
        data-slot="edit-form"
        className="flex h-full flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        {children}
      </form>
    </main>
  );
}

const wideTextClass = "max-w-190";

/** 限制整份文字最多多宽, wide 时宽一点 */
export function PageText({ wide = false, children }: { wide?: boolean; children: ReactNode }) {
  return <div className={wide ? wideTextClass : "max-w-180"}>{children}</div>;
}

/** 画 PageForm 里剩下的高度: 提醒和占满的输入框, 和 wide 的 PageText 一样宽 */
export function PageFormText({ children }: { children: ReactNode }) {
  return (
    <div className={clsx(wideTextClass, "flex min-h-0 flex-1 flex-col gap-3")}>{children}</div>
  );
}

/** 画正文右边的一列, 放对照着看的内容 */
export function PageAside({ children }: { children: ReactNode }) {
  return <aside className="w-86 shrink-0 border-l px-5 py-7">{children}</aside>;
}

/** 画没有侧栏时的正文区, 窄一点, 左右居中 */
export function NarrowPage({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-160 flex-col gap-8 px-10 pt-18 pb-12">
      {children}
    </main>
  );
}

/** 画没有侧栏时页面最上面的 logo, 后面可以跟一段文字 */
export function PageBrand({ logo, children }: { logo: ReactNode; children?: ReactNode }) {
  // 最小高度是一行文字的高度, 不写文字时下面的内容不上移
  return (
    <div className="flex min-h-5.5 items-center gap-2 [&>svg]:h-4.5 [&>svg]:shrink-0">
      {logo}
      {children && (
        <Title as="span" size="small" strong>
          {children}
        </Title>
      )}
    </div>
  );
}

/** 画固定在正文区顶上的一块: 标题和下面的一排; 行从它下面滚过去, 所以要有底色 */
export function PageTop({ children }: { children: ReactNode }) {
  // 高 140px, 固定的表头接在它下面
  return (
    <div className="sticky top-0 z-10 -mt-7 -mb-8 flex h-35 shrink-0 flex-col gap-8 bg-background pt-7">
      {children}
    </div>
  );
}

/** 画标题下面的一排: 排法、筛选, 不折行, 放不下时自己左右滚动 */
export function PageToolbar({ children }: { children: ReactNode }) {
  return (
    // 会滚动的框裁掉外面的焦点圈, 四边各让出 4px
    <div className="-m-1 flex h-10 items-center gap-2 overflow-x-auto p-1 [scrollbar-width:none] *:shrink-0 [&>label]:ml-1 [&>label]:whitespace-nowrap">
      {children}
    </div>
  );
}

const LIST = "page-list";
const DETAIL = "page-detail";
const HALF = 50;

/** 返回右边占百分之 detailWidth 时两栏各占多少 */
function columnsLayout(detailWidth: number) {
  return { [LIST]: 100 - detailWidth, [DETAIL]: detailWidth };
}

/** 取左边一栏最窄多少, 和两栏加中间的线最少要多宽; hideClass 里的宽和 both 一样 */
function columnWidths() {
  // 左边是列表收到最后一档的宽度, 加左右留白 64; 右边最窄 400
  switch (currentLanguage()) {
    case "zh-CN":
      return { list: 492, both: 893, hideClass: "@max-[893px]/columns:hide-detail" };
    case "en":
      return { list: 544, both: 945, hideClass: "@max-[945px]/columns:hide-detail" };
  }
}

/** 判断正文区现在放不放得下两栏 */
export function fitsTwoColumns(): boolean {
  return (document.querySelector("main")?.offsetWidth ?? 0) >= columnWidths().both;
}

/** 画分成左右两栏的正文区, 占满一屏, 两栏各自滚动, 中间的线能拖, 双击回到对半分; 没有 PageDetail 时左边占满 */
export function PageColumns({
  detailWidth,
  onDetailWidthChange,
  detailHides = false,
  children,
}: {
  /** 打开时右边占两栏的百分之几 */
  detailWidth: number;
  onDetailWidthChange: (width: number) => void;
  /** 两栏放不下时先藏起右边一栏, 不写就一起变窄 */
  detailHides?: boolean;
  children: ReactNode;
}) {
  const hasDetail = Children.toArray(children).some(
    (child) => isValidElement(child) && child.type === PageDetail,
  );
  const group = useRef<GroupImperativeHandle>(null);
  const element = useRef<HTMLDivElement>(null);
  const isHalf = hasDetail && detailWidth === HALF;
  useLayoutEffect(() => {
    if (!isHalf || !element.current) return;
    // 放不下一半时库记的是停住的位置, 变宽后要重新分才回到一半
    const observer = new ResizeObserver(() => group.current?.setLayout(columnsLayout(HALF)));
    observer.observe(element.current);
    return () => observer.disconnect();
  }, [isHalf]);
  return (
    <main className="@container/columns h-dvh min-w-0 flex-1">
      <ResizablePanelGroup
        groupRef={group}
        elementRef={element}
        className={clsx(
          hasDetail ? "[--list-end:--spacing(6)]" : "[--list-end:--spacing(10)]",
          detailHides && columnWidths().hideClass,
        )}
        // 没有右边一栏时也给的话, 服务端画的第一眼左边不占满
        defaultLayout={hasDetail ? columnsLayout(detailWidth) : undefined}
        onLayoutChanged={(layout, { isUserInteraction }) => {
          // 窗口变宽变窄、侧栏收起也会走到这里, 不是人拖的不算
          const width = layout[DETAIL];
          if (isUserInteraction && width !== undefined) onDetailWidthChange(width);
        }}
        onDoubleClick={({ target }) => {
          if (!(target as Element).closest("[data-separator]")) return;
          group.current?.setLayout(columnsLayout(HALF));
          onDetailWidthChange(HALF);
        }}
      >
        {children}
      </ResizablePanelGroup>
    </main>
  );
}

// 库在每一栏里自带会滚动的一层, 关掉它, 只留自己的
const panelStyle = { overflow: "visible" };

/** 画左边一栏, 放列表; scrollRef 接到会滚动的那一层 */
export function PageList({
  scrollRef,
  children,
}: {
  scrollRef?: Ref<HTMLDivElement>;
  children: ReactNode;
}) {
  return (
    <ResizablePanel id={LIST} minSize={columnWidths().list} style={panelStyle}>
      <div ref={scrollRef} className="h-full overflow-y-auto">
        {/* 留白写在里面一层, 固定在顶上的东西才贴着边 */}
        <div className="flex flex-col gap-8 pt-7 pr-(--list-end) pb-12 pl-10">{children}</div>
      </div>
    </ResizablePanel>
  );
}

/** 画右边一栏和它左边的线, 放列表里选中的那个; current 是选中的编号, 换了以后里面全部重来 */
export function PageDetail({ current, children }: { current: string; children: ReactNode }) {
  return (
    <>
      <ResizableHandle
        // 库自带的双击存的是停住的位置, 换成 PageColumns 里的
        disableDoubleClick
        // before 是能抓的范围, 和库里的一样宽; after 是盖在上面的粗线, 不占地方
        className="before:absolute before:inset-y-0 before:left-1/2 before:w-2.5 before:-translate-x-1/2 after:w-0.5 hover:after:bg-ring focus-visible:ring-0 focus-visible:after:bg-ring data-[separator=active]:after:bg-ring"
      />
      <ResizablePanel id={DETAIL} minSize={400} maxSize="60%" style={panelStyle}>
        <div
          key={current}
          className="flex h-full flex-col gap-7 overflow-y-auto px-8 pt-7 pb-12 *:shrink-0"
        >
          <ExpandButtonContext value={false}>{children}</ExpandButtonContext>
        </div>
      </ResizablePanel>
    </>
  );
}

/** 画内容放在正中间的正文区, 从上往下排 */
export function CenteredPage({ children }: { children: ReactNode }) {
  return (
    // 上面空出展开侧栏的按钮那么高, 内容再长也不碰到它
    <main className="relative flex min-h-dvh min-w-0 flex-1 flex-col items-center justify-center gap-4 px-10 pt-18 pb-23 wrap-anywhere">
      <div className="absolute top-7 left-10">
        <ExpandButton line="title" />
      </div>
      {children}
    </main>
  );
}

/** 画正文区里居中的一小块: 一句话, 下面是说明或按钮 */
export function PageNotice({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-50 flex-col items-center justify-center gap-3 text-center wrap-anywhere">
      {children}
    </div>
  );
}

/** 画占满正文区宽度的一张图片, 小图居中, 大图缩到放得下 */
export function PageImage(props: { src: string; alt: string }) {
  return (
    <div className="flex justify-center rounded-lg bg-muted">
      <img {...props} alt={props.alt} className="max-w-full rounded-lg" />
    </div>
  );
}

/** 画正中间的一块说明, 里面靠左排 */
export function PageMessage({ children }: { children: ReactNode }) {
  return <div className="flex w-full max-w-140 flex-col gap-4 wrap-anywhere">{children}</div>;
}

/** 画说明下面的一排按钮 */
export function PageMessageActions({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}
