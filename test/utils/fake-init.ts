import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { PlatformChoice } from "../../src/domain/platform.ts";
import { changeSettings } from "../../src/services/config.ts";
import { createCairnDir } from "../../src/store/create.ts";

export type FakeProject = {
  /** 临时目录, 项目文件夹在它下面, 清理时整个删掉 */
  base: string;
  /** 项目文件夹 (.cairn/ 的上一级), 传给 locateRoot / cairnPaths 的就是它 */
  root: string;
  cleanup: () => void;
};

/** fakeInit 写进 project.json 的 id; 用户目录里的配置不建, 要用的测试自己拿临时 home 建 */
export const FAKE_ID = "0123abcd";

/**
 * 搭一个 .cairn/ 和 cairn init 建出来的一字不差的项目: 走的是同一个 createCairnDir, id 固定为 FAKE_ID
 * skill、说明文件和 ~/.cairn_data/ 不建, 这些测试用不到
 * 用法: const { root, cleanup } = fakeInit(); afterEach(cleanup)
 */
export function fakeInit(answers = { title: "test", description: "测试项目" }): FakeProject {
  // macOS 的 tmpdir 是 /var -> /private/var 的符号链接, 先取真实路径, 不然和 process.cwd() 对不上
  const base = realpathSync(mkdtempSync(join(tmpdir(), "cairn-test-")));
  const root = join(base, "proj");
  mkdirSync(root);
  createCairnDir(root, { id: FAKE_ID, ...answers });
  return { base, root, cleanup: () => rmSync(base, { recursive: true, force: true }) };
}

/** 在临时 home 里记下 fakeInit 的项目选的平台, 已有的档位和语言留着 */
export function recordPlatform(home: string, platform: PlatformChoice): void {
  changeSettings(home, FAKE_ID, { levels: {}, languages: {}, platform });
}
