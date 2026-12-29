import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { ActionFunctionArgs } from "react-router";
import revealFile from "reveal-file";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { changeWeb } from "../src/services/web.ts";
import { globalDataPaths } from "../src/store/paths.ts";
import { t } from "../src/utils/i18n.ts";
import type { OpenFileRequest } from "../src/web/app/components/open-in-editor-button.tsx";
import { action } from "../src/web/app/routes/open-file.tsx";

// 用编辑器打开、在文件夹中显示: PATH 里只有假的命令, 不会真的弹出程序

vi.mock("reveal-file", () => ({ default: vi.fn() }));

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "cairn-open-"));
  mkdirSync(join(dir, "bin"));
  vi.stubEnv("PATH", join(dir, "bin"));
  vi.stubEnv("HOME", join(dir, "home"));
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.mocked(revealFile).mockReset();
  rmSync(dir, { recursive: true });
});

const useSystem = (platform: NodeJS.Platform) =>
  vi.spyOn(process, "platform", "get").mockReturnValue(platform);

/** 放一个假命令, 把收到的参数记下来, 再跑 body */
const fakeCommand = (name: string, body = "") => {
  const file = join(dir, "bin", name);
  writeFileSync(
    file,
    `#!/bin/sh
printf '%s\\0' "$@" > '${dir}/${name}.part'
/bin/mv '${dir}/${name}.part' '${dir}/${name}.args'
${body}
`,
  );
  chmodSync(file, 0o755);
};

/** 读出假命令收到的参数 */
const received = (name: string) =>
  readFileSync(join(dir, `${name}.args`), "utf8")
    .split("\0")
    .slice(0, -1);

/** 放一个要打开的文件, 返回它的路径 */
const makeFile = (name: string) => {
  const file = join(dir, name);
  writeFileSync(file, "");
  return file;
};

const submit = (request: OpenFileRequest) =>
  action({
    request: new Request("http://127.0.0.1/open-file", {
      method: "POST",
      body: JSON.stringify(request),
    }),
  } as ActionFunctionArgs);

const inEditor = (path: string) => submit({ path, how: "editor" });
const inFolder = (path: string) => submit({ path, how: "folder" });

const opened = { kind: "done", value: null };
const refused = (reason: string) => ({ kind: "refused", reason });

// 空格、引号、中文、像命令的写法都原样传过去
const ODD_NAMES = ['it\'s "a" $(x) 文件.sh', "a.ts", "没有扩展名"];

describe("open a text file in the editor", () => {
  describe("on macOS", () => {
    beforeEach(() => useSystem("darwin"));

    it.each(ODD_NAMES)("runs open -t: %s", async (name) => {
      fakeCommand("open");
      const file = makeFile(name);
      expect(await inEditor(file)).toEqual(opened);
      expect(received("open")).toEqual(["-t", file]);
    });

    it("gives what the system said when the command fails", async () => {
      const file = makeFile("a.md");
      fakeCommand("open", "echo 'LSOpenURLsWithRole() failed' >&2; exit 1");
      expect(await inEditor(file)).toEqual(refused("LSOpenURLsWithRole() failed"));
    });
  });

  describe("on Windows", () => {
    beforeEach(() => useSystem("win32"));

    it.each(ODD_NAMES)("runs notepad: %s", async (name) => {
      fakeCommand("notepad");
      const file = makeFile(name);
      expect(await inEditor(file)).toEqual(opened);
      await vi.waitFor(() => expect(received("notepad")).toEqual([file]), { timeout: 3000 });
    });

    it("does not wait for the window to close", async () => {
      fakeCommand("notepad", `/bin/sleep 1; echo > '${dir}/closed'`);
      expect(await inEditor(makeFile("a.md"))).toEqual(opened);
      expect(existsSync(join(dir, "closed"))).toBe(false);
      await vi.waitFor(() => expect(existsSync(join(dir, "closed"))).toBe(true), { timeout: 5000 });
    });

    it("gives the reason when notepad does not start", async () => {
      expect(await inEditor(makeFile("a.md"))).toEqual(refused("spawn notepad ENOENT"));
    });
  });

  describe("on Linux", () => {
    beforeEach(() => useSystem("linux"));

    it.each(ODD_NAMES)("runs gtk-launch with the default text editor: %s", async (name) => {
      fakeCommand("xdg-mime", "echo org.gnome.TextEditor.desktop");
      fakeCommand("gtk-launch");
      const file = makeFile(name);
      expect(await inEditor(file)).toEqual(opened);
      expect(received("xdg-mime")).toEqual(["query", "default", "text/plain"]);
      expect(received("gtk-launch")).toEqual(["org.gnome.TextEditor.desktop", file]);
    });

    it("does not wait for an editor that keeps the output open", async () => {
      fakeCommand("xdg-mime", "echo vim.desktop");
      fakeCommand("gtk-launch", `(/bin/sleep 1; echo > '${dir}/closed') &`);
      expect(await inEditor(makeFile("a.md"))).toEqual(opened);
      expect(existsSync(join(dir, "closed"))).toBe(false);
      await vi.waitFor(() => expect(existsSync(join(dir, "closed"))).toBe(true), { timeout: 5000 });
    });

    it("gives what the system said when a command fails", async () => {
      const file = makeFile("a.md");
      expect(await inEditor(file)).toEqual(refused("spawn xdg-mime ENOENT"));
      fakeCommand("xdg-mime", "echo gone.desktop");
      expect(await inEditor(file)).toEqual(refused("spawn gtk-launch ENOENT"));
      fakeCommand("gtk-launch", "echo 'gtk-launch: no such application gone' >&2; exit 2");
      expect(await inEditor(file)).toEqual(refused("gtk-launch: no such application gone"));
    });
  });
});

describe("open a text file in VS Code", () => {
  beforeEach(() => changeWeb(join(dir, "home"), { editor: "vscode" }));

  describe("on macOS", () => {
    beforeEach(() => useSystem("darwin"));

    it.each(ODD_NAMES)("runs open -b: %s", async (name) => {
      fakeCommand("open");
      const file = makeFile(name);
      expect(await inEditor(file)).toEqual(opened);
      expect(received("open")).toEqual(["-b", "com.microsoft.VSCode", file]);
    });

    it("gives what the system said when it is not installed", async () => {
      const reason = "Unable to find application with bundle identifier com.microsoft.VSCode";
      fakeCommand("open", `echo '${reason}' >&2; exit 1`);
      expect(await inEditor(makeFile("a.md"))).toEqual(refused(reason));
    });
  });

  describe("on Windows", () => {
    beforeEach(() => useSystem("win32"));

    it.each(ODD_NAMES)("runs code through PowerShell: %s", async (name) => {
      fakeCommand("powershell", `printf '%s' "$CAIRN_FILE" > '${dir}/env'`);
      const file = makeFile(name);
      expect(await inEditor(file)).toEqual(opened);
      expect(received("powershell")).toEqual([
        "-NoProfile",
        "-Command",
        "$ErrorActionPreference = 'Stop'\n& code ('\"' + $env:CAIRN_FILE + '\"')\nexit $LASTEXITCODE",
      ]);
      expect(readFileSync(join(dir, "env"), "utf8")).toBe(file);
    });

    it("gives what the system said when it is not installed", async () => {
      const reason = "The term code is not recognized";
      fakeCommand("powershell", `echo '${reason}' >&2; exit 1`);
      expect(await inEditor(makeFile("a.md"))).toEqual(refused(reason));
    });
  });

  describe("on Linux", () => {
    beforeEach(() => useSystem("linux"));

    it.each(ODD_NAMES)("runs code: %s", async (name) => {
      fakeCommand("code");
      const file = makeFile(name);
      expect(await inEditor(file)).toEqual(opened);
      expect(received("code")).toEqual([file]);
    });

    it("gives the reason when it is not installed or fails", async () => {
      const file = makeFile("a.md");
      expect(await inEditor(file)).toEqual(refused("spawn code ENOENT"));
      fakeCommand("code", "echo 'cannot open display' >&2; exit 1");
      expect(await inEditor(file)).toEqual(refused("cannot open display"));
    });
  });

  it("goes back to the system text editor once that is chosen", async () => {
    useSystem("darwin");
    fakeCommand("open");
    changeWeb(join(dir, "home"), { editor: "system" });
    const file = makeFile("a.md");
    expect(await inEditor(file)).toEqual(opened);
    expect(received("open")).toEqual(["-t", file]);
  });
});

it("opens nothing when web.json cannot be read", async () => {
  useSystem("darwin");
  fakeCommand("open");
  mkdirSync(globalDataPaths(join(dir, "home")).dir, { recursive: true });
  const { web } = globalDataPaths(join(dir, "home"));
  writeFileSync(web, '{"editor":"vim"}');
  expect(await inEditor(makeFile("a.md"))).toEqual(
    refused(expect.stringContaining(t("common.json.invalidEditor")) as unknown as string),
  );
  expect(existsSync(join(dir, "open.args"))).toBe(false);
});

describe("show a file in its folder", () => {
  it.each(["darwin", "win32", "linux"] as const)("hands the path over on %s", async (platform) => {
    useSystem(platform);
    const file = makeFile("a.sh");
    expect(await inFolder(file)).toEqual(opened);
    expect(await inFolder(dir)).toEqual(opened);
    expect(vi.mocked(revealFile).mock.calls).toEqual([[file], [dir]]);
  });

  it("gives what the system said when it fails", async () => {
    const file = makeFile("a.sh");
    const failed = Object.assign(new Error("Command failed: gdbus call"), { stderr: "no bus\n" });
    vi.mocked(revealFile).mockRejectedValue(failed);
    expect(await inFolder(file)).toEqual(refused("no bus"));
    vi.mocked(revealFile).mockRejectedValue(new Error("spawn gdbus ENOENT"));
    expect(await inFolder(file)).toEqual(refused("spawn gdbus ENOENT"));
  });
});

describe("the submitted path", () => {
  beforeEach(() => {
    useSystem("darwin");
    fakeCommand("open");
  });

  it("opens nothing when the file does not exist", async () => {
    const missing = join(dir, "missing.md");
    expect(await inEditor(missing)).toEqual(refused(t("web.tree.fileNotFound")));
    expect(await inFolder(missing)).toEqual(refused(t("web.tree.fileNotFound")));
    expect(existsSync(join(dir, "open.args"))).toBe(false);
    expect(revealFile).not.toHaveBeenCalled();
  });

  it("is only ever a file name, even a URL or an option", async () => {
    vi.spyOn(process, "cwd").mockReturnValue(dir);
    expect(await inEditor("https://example.com/")).toEqual(refused(t("web.tree.fileNotFound")));
    mkdirSync(join(dir, "https:"));
    for (const name of ["-R", "https:/example.com"]) {
      const file = makeFile(name);
      expect(await inEditor(name)).toEqual(opened);
      expect(received("open")).toEqual(["-t", file]);
      expect(await inFolder(name)).toEqual(opened);
      expect(revealFile).toHaveBeenLastCalledWith(resolve(dir, name));
    }
  });
});
