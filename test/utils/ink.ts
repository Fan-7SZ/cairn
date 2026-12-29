import { EventEmitter } from "node:events";
import { render } from "ink";
import type { ReactElement } from "react";

// 在进程里开 Ink 应用, 按键、读画面

// 按键的转义序列
export const ENTER = "\r";
export const ESC = "\u001b";
export const UP = "\u001b[A";
export const DOWN = "\u001b[B";
export const RIGHT = "\u001b[C";
export const LEFT = "\u001b[D";
export const SHIFT_UP = "\u001b[1;2A";
export const SHIFT_DOWN = "\u001b[1;2B";
export const TAB = "\t";
export const SHIFT_TAB = "\u001b[Z";
export const BACKSPACE = "\u007f";
export const CTRL_C = "\u0003";

/** 按完单独一个 Esc 后等几毫秒 */
// Ink 等 20 毫秒判断单独的 Esc 是不是转义序列的开头, 过了才把它当 Esc 发出去
const ESC_WAIT_MS = 30;

/** 等画面稳定的上限 */
const SETTLE_TIMEOUT_MS = 5000;

/** 描述进程里开着的 Ink 应用 */
export type InkApp = {
  /** 按顺序一个一个按键, 每个都等 Ink 画完再按下一个 */
  press: (...keys: string[]) => Promise<void>;
  /** 改假终端的宽高, 等 Ink 按新尺寸画完 */
  resize: (columns: number, rows: number) => Promise<void>;
  /** 返回最后画出的一帧 */
  frame: () => string;
  /** 返回最近一次 press 里各个键写出的所有帧, 按写出的顺序 */
  frames: () => string[];
  /** 卸载应用 */
  unmount: () => void;
};

/** 收下 Ink 写的每一帧的假 stdout */
class FakeStdout extends EventEmitter {
  readonly isTTY = true;
  columns: number;
  rows: number;
  /** 写过几帧 */
  count = 0;
  /** 最后一帧 */
  last = "";
  /** 从上次清空以来写出的各帧 */
  written: string[] = [];

  constructor(columns: number, rows: number) {
    super();
    this.columns = columns;
    this.rows = rows;
  }

  /** 收下一次写入, 空串不算一帧 */
  write(data: string, callback?: () => void): boolean {
    // Ink 等写完时会写一个空串带回调
    if (data !== "") {
      this.count++;
      this.last = data;
      this.written.push(data);
    }
    callback?.();
    return true;
  }
}

/** 存下按键、发 readable 让 Ink 来读的假 stdin */
class FakeStdin extends EventEmitter {
  readonly isTTY = true;
  private chunks: string[] = [];

  setRawMode(): this {
    return this;
  }
  setEncoding(): this {
    return this;
  }
  ref(): this {
    return this;
  }
  unref(): this {
    return this;
  }
  resume(): this {
    return this;
  }
  pause(): this {
    return this;
  }

  /** 交出一次存下的按键, 没有了返回 null */
  read(): string | null {
    return this.chunks.shift() ?? null;
  }

  /** 存下一个按键, 通知 Ink 来读 */
  send(key: string): void {
    // 没人读时按键会留到下一次 readable 才被读到, 和后面的键连成一串
    if (this.listenerCount("readable") === 0) throw new Error("nothing is reading stdin");
    this.chunks.push(key);
    this.emit("readable");
  }
}

/** 在给定宽高的假终端里开一个 Ink 应用, 等它画完 */
export async function renderInk(
  node: ReactElement,
  { columns, rows }: { columns: number; rows: number },
): Promise<InkApp> {
  // 宽高都要给: 缺一个 Ink 就改读真终端的尺寸
  const stdout = new FakeStdout(columns, rows);
  const stdin = new FakeStdin();
  const instance = render(node, {
    stdout: stdout as unknown as NodeJS.WriteStream,
    stdin: stdin as unknown as NodeJS.ReadStream,
    stderr: new FakeStdout(columns, rows) as unknown as NodeJS.WriteStream,
    // debug 模式每画一帧就把整帧写进 stdout, 不擦不挪光标
    debug: true,
    // 显式给: 不给时 Ink 按环境判断, CI 变量会让它变成 false
    interactive: true,
    exitOnCtrlC: false,
    patchConsole: false,
  });

  /** 等 Ink 跑完更新和 effect, 连着两轮不再出新帧为止 */
  async function settle(): Promise<void> {
    const start = Date.now();
    // 改终端宽高不在 useInput 的 discreteUpdates 里, React 排到下一轮才画, 一轮没有新帧还不算完
    for (let quiet = 0; quiet < 2; ) {
      const before = stdout.count;
      await instance.waitUntilRenderFlush();
      quiet = stdout.count === before ? quiet + 1 : 0;
      if (Date.now() - start > SETTLE_TIMEOUT_MS) {
        throw new Error(
          `Ink kept drawing for ${SETTLE_TIMEOUT_MS} ms; last frame:\n${stdout.last}`,
        );
      }
    }
  }

  await settle();
  return {
    async press(...keys) {
      stdout.written = [];
      for (const key of keys) {
        stdin.send(key);
        if (key === ESC) await new Promise((resolve) => setTimeout(resolve, ESC_WAIT_MS));
        await settle();
      }
    },
    async resize(columns, rows) {
      stdout.columns = columns;
      stdout.rows = rows;
      // Ink 和 useWindowSize 都听 stdout 的 resize 事件
      stdout.emit("resize");
      await settle();
    },
    frame: () => stdout.last,
    frames: () => [...stdout.written],
    unmount: () => instance.unmount(),
  };
}
