import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ActionFunction, ActionFunctionArgs, ServerBuild } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rememberProject } from "../src/services/web.ts";
import { createCard, createTask, createVersion } from "../src/store/create.ts";
import { openDb } from "../src/store/db/db.ts";
import {
  cairnPaths,
  cardPaths,
  globalDataPaths,
  taskPaths,
  versionPaths,
} from "../src/store/paths.ts";
import { initI18n, type Language, t } from "../src/utils/i18n.ts";
import type { FileChoice } from "../src/web/app/components/content-dialogs.tsx";
import type { Owner } from "../src/web/app/edit-request.ts";
import { chooseFile, chooseFolder } from "../src/web/app/file-window.server.ts";
import { action } from "../src/web/app/routes/choose-file.tsx";
import { action as chooseFolderAction } from "../src/web/app/routes/choose-folder.tsx";
import { createApp, listen } from "../src/web/server.ts";
import { FAKE_ID, fakeInit } from "./utils/fake-init.ts";

// 系统的选文件窗口: PATH 里只有假的命令, 不会真的弹出来

/** 描述假命令怎么结束 */
type Ending = { stdout?: string; stderr?: string; code?: number };

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "cairn-window-"));
  mkdirSync(join(dir, "bin"));
  vi.stubEnv("PATH", join(dir, "bin"));
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true });
});

const useSystem = (platform: NodeJS.Platform) =>
  vi.spyOn(process, "platform", "get").mockReturnValue(platform);

/** 放一个假命令, 把收到的参数和环境变量记下来, 再照 ending 结束 */
const fakeCommand = (name: string, { stdout = "", stderr = "", code = 0 }: Ending) => {
  writeFileSync(join(dir, "stdout"), stdout);
  writeFileSync(join(dir, "stderr"), stderr);
  const file = join(dir, "bin", name);
  writeFileSync(
    file,
    `#!/bin/sh
printf '%s\\0' "$@" > '${dir}/args'
printf '%s\\0' "$CAIRN_PROMPT" "$CAIRN_FOLDER" > '${dir}/env'
/bin/cat '${dir}/stdout'
/bin/cat '${dir}/stderr' >&2
exit ${code}
`,
  );
  chmodSync(file, 0o755);
};

/** 放一个假命令, 一直开着, 只记下自己的进程号 */
const openCommand = (name: string) => {
  const file = join(dir, "bin", name);
  writeFileSync(file, `#!/bin/sh\necho $$ > '${dir}/pid'\nexec /bin/sleep 5\n`);
  chmodSync(file, 0o755);
};

/** 等假命令开始跑, 返回它的进程号 */
const started = () =>
  vi.waitFor(
    () => {
      const pid = Number(readFileSync(join(dir, "pid"), "utf8"));
      expect(pid).toBeGreaterThan(0);
      return pid;
    },
    { timeout: 3000 },
  );

/** 等一个进程结束 */
const ended = (pid: number) =>
  vi.waitFor(() => expect(() => process.kill(pid, 0)).toThrow("ESRCH"));

/** 读出假命令记下的参数或环境变量 */
const received = (what: "args" | "env") =>
  readFileSync(join(dir, what), "utf8").split("\0").slice(0, -1);

const ODD_FOLDER = `/tmp/it's a "煮啥" $(x) 文件夹`;
const ODD_FILE = `${ODD_FOLDER}/it's "a" 文件.md `;
const canceled: FileChoice = { kind: "canceled" };
const unavailable: FileChoice = { kind: "unavailable" };

/** 一直不中止的 signal */
const kept = new AbortController().signal;

const windows = [
  ["a file", (signal = kept) => chooseFile("/docs", signal)],
  ["a folder", (signal = kept) => chooseFolder(signal)],
] as const;

describe.each(windows)("choosing %s", (_name, open) => {
  describe("on macOS", () => {
    beforeEach(() => useSystem("darwin"));

    it("returns the chosen path", async () => {
      fakeCommand("osascript", { stdout: `${ODD_FILE}\n` });
      expect(await open()).toEqual({ kind: "chosen", path: ODD_FILE });
    });

    it("tells when it was canceled", async () => {
      fakeCommand("osascript", { stderr: "0:9: execution error: 用户已取消。 (-128)\n", code: 1 });
      expect(await open()).toEqual(canceled);
    });

    it("tells when the window could not open", async () => {
      expect(await open()).toEqual(unavailable);
      const stderr = "execution error: File /docs-128 wasn’t found. (-43)\n";
      fakeCommand("osascript", { stderr, code: 1 });
      expect(await open()).toEqual(unavailable);
    });
  });

  describe("on Windows", () => {
    beforeEach(() => useSystem("win32"));

    it("returns the chosen path", async () => {
      fakeCommand("powershell", { stdout: "C:\\it's 文件夹\\a.md" });
      expect(await open()).toEqual({ kind: "chosen", path: "C:\\it's 文件夹\\a.md" });
    });

    it("tells when it was canceled", async () => {
      fakeCommand("powershell", {});
      expect(await open()).toEqual(canceled);
    });

    it("tells when the window could not open", async () => {
      expect(await open()).toEqual(unavailable);
      fakeCommand("powershell", { stderr: "Add-Type : ...", code: 1 });
      expect(await open()).toEqual(unavailable);
    });
  });

  describe("on Linux", () => {
    beforeEach(() => useSystem("linux"));

    it("returns the chosen path", async () => {
      fakeCommand("zenity", { stdout: `${ODD_FILE}\n` });
      expect(await open()).toEqual({ kind: "chosen", path: ODD_FILE });
    });

    it("tells when it was canceled", async () => {
      const stderr = "Gtk-Message: GtkDialog mapped without a transient parent.\n";
      fakeCommand("zenity", { stderr, code: 1 });
      expect(await open()).toEqual(canceled);
    });

    it("tells when the window could not open", async () => {
      // 没装 zenity
      expect(await open()).toEqual(unavailable);
      fakeCommand("zenity", { stderr: "Gtk-WARNING **: cannot open display: \n", code: 1 });
      expect(await open()).toEqual(unavailable);
      fakeCommand("zenity", { code: 255 });
      expect(await open()).toEqual(unavailable);
    });
  });
});

describe.each(windows)("closing the window for %s", (_name, open) => {
  it.each([
    ["darwin", "osascript"],
    ["win32", "powershell"],
    ["linux", "zenity"],
  ] as const)("ends the command on %s when aborted", async (platform, command) => {
    useSystem(platform);
    openCommand(command);
    const request = new AbortController();
    const choice = open(request.signal);
    const pid = await started();
    request.abort();
    await ended(pid);
    await choice;
  });
});

describe("what the commands receive", () => {
  afterEach(() => initI18n("en"));

  // 带空格、单引号、双引号、中文的文件夹
  describe.each<Language>(["en", "zh-CN"])("in %s", (language) => {
    beforeEach(() => initI18n(language));

    it("passes the prompt and the folder to osascript as arguments", async () => {
      useSystem("darwin");
      fakeCommand("osascript", { stdout: "/a\n" });
      await chooseFile(ODD_FOLDER, kept);
      expect(received("args")).toEqual([
        "-e",
        `on run argv
  POSIX path of (choose file with prompt (item 1 of argv) default location (POSIX file (item 2 of argv)))
end run`,
        t("web.fileWindow.file"),
        ODD_FOLDER,
      ]);
      await chooseFolder(kept);
      expect(received("args")).toEqual([
        "-e",
        `on run argv
  POSIX path of (choose folder with prompt (item 1 of argv))
end run`,
        t("web.fileWindow.folder"),
      ]);
    });

    it("passes the prompt and the folder to PowerShell in the environment", async () => {
      useSystem("win32");
      fakeCommand("powershell", {});
      await chooseFile(ODD_FOLDER, kept);
      expect(received("env")).toEqual([t("web.fileWindow.file"), ODD_FOLDER]);
      const fileScript = received("args").at(-1);
      await chooseFile("/other", kept);
      expect(received("args")).toEqual(["-NoProfile", "-STA", "-Command", fileScript]);
      expect(fileScript).toContain("OpenFileDialog");
      await chooseFolder(kept);
      expect(received("env")).toEqual([t("web.fileWindow.folder"), ""]);
      expect(received("args").at(-1)).toContain("FolderBrowserDialog");
    });

    it("passes the prompt and the folder to zenity as arguments", async () => {
      useSystem("linux");
      fakeCommand("zenity", { stdout: "/a\n" });
      await chooseFile(ODD_FOLDER, kept);
      expect(received("args")).toEqual([
        "--file-selection",
        `--title=${t("web.fileWindow.file")}`,
        `--filename=${ODD_FOLDER}/`,
      ]);
      await chooseFolder(kept);
      expect(received("args")).toEqual([
        "--file-selection",
        `--title=${t("web.fileWindow.folder")}`,
        "--directory",
      ]);
    });
  });

  it("drops the slash macOS puts after a folder", async () => {
    useSystem("darwin");
    fakeCommand("osascript", { stdout: "/Users/me/煮啥/\n" });
    expect(await chooseFolder(kept)).toEqual({ kind: "chosen", path: "/Users/me/煮啥" });
    fakeCommand("osascript", { stdout: "/\n" });
    expect(await chooseFolder(kept)).toEqual({ kind: "chosen", path: "/" });
  });
});

describe("the choose-file route", () => {
  let root: string;
  let cleanup: () => void;

  beforeEach(() => {
    const fake = fakeInit();
    ({ root, cleanup } = fake);
    const home = join(fake.base, "home");
    vi.stubEnv("HOME", home);
    mkdirSync(globalDataPaths(home).dir, { recursive: true });
    rememberProject(home, root);
    const db = openDb(cairnPaths(root).db);
    createCard(db, root, { type: "story", title: "卡片" });
    createTask(db, root, { cardId: "C1", title: "Task" }, "en");
    createVersion(db, root, { type: "y", gates: [] });
    db.close();
    useSystem("darwin");
    fakeCommand("osascript", { stdout: "/docs/a.md\n" });
  });

  afterEach(() => cleanup());

  // 浏览器断开要经过 cairn web 和 React Router 才传到 action
  it.each<[string, ActionFunction]>([
    ["a file", action],
    ["a folder", chooseFolderAction],
  ])("ends the command for %s when the browser disconnects", async (_name, action) => {
    openCommand("osascript");
    const build = {
      routes: { choose: { id: "choose", path: ":project/choose-file", module: { action } } },
      entry: { module: {} },
      assets: {},
      ssr: true,
      routeDiscovery: { mode: "initial" },
    } as unknown as ServerBuild;
    const { server } = await listen(createApp(build, dir), 0);
    try {
      const { port } = server.address() as AddressInfo;
      const request = new AbortController();
      const response = fetch(`http://127.0.0.1:${port}/${FAKE_ID}/choose-file`, {
        method: "POST",
        body: JSON.stringify({ kind: "project" }),
        signal: request.signal,
      });
      const pid = await started();
      request.abort();
      await expect(response).rejects.toThrow("aborted");
      await ended(pid);
    } finally {
      server.close();
    }
  });

  const submit = (owner: Owner) => {
    const request = new Request(`http://127.0.0.1/${FAKE_ID}/choose-file`, {
      method: "POST",
      body: JSON.stringify(owner),
    });
    return action({ request, params: { project: FAKE_ID } } as unknown as ActionFunctionArgs);
  };

  it.each<[string, Owner, () => string]>([
    ["card", { kind: "card", id: "C1" }, () => cardPaths(root, "C1").dir],
    ["task", { kind: "task", id: "T1" }, () => taskPaths(root, "C1", "T1").dir],
    ["version", { kind: "version", id: "V1" }, () => versionPaths(root, "V1").dir],
    ["project", { kind: "project" }, () => root],
  ])("starts in the folder of the %s", async (_name, owner, folder) => {
    expect(await submit(owner)).toEqual({ kind: "chosen", path: "/docs/a.md" });
    expect(received("args").at(-1)).toBe(folder());
  });

  it.each(["card", "task", "version"] as const)(
    "opens nothing for a %s that does not exist",
    async (kind) => {
      await expect(submit({ kind, id: "../../.." })).rejects.toMatchObject({
        data: { kind: "notFound" },
      });
      expect(() => received("args")).toThrow("ENOENT");
    },
  );
});
