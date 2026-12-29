import { explainDbError, openProjectAt, type ProjectContext } from "../services/context.ts";
import { RefusedError } from "../services/errors.ts";
import { JsonFileError } from "../store/json.ts";
import { LocateError, locateRoot } from "../store/locate.ts";
import { t } from "../utils/i18n.ts";
import { refusalText } from "./render/errors.ts";
import { error as errorNotice } from "./render/shared/badge.ts";

// 这条命令打开的项目, 出错时用来说清是哪个路径
let openedRoot: string | undefined;

/** 把命令里抛出的错打到 stderr 并退出 */
export function fail(thrown: unknown): never {
  const error = openedRoot === undefined ? thrown : explainDbError(thrown, openedRoot);
  const lines: string[] = [];
  switch (true) {
    case error instanceof LocateError:
      lines.push(error.message);
      break;
    case error instanceof JsonFileError:
      lines.push(t("common.invalidFile", { file: error.file }), ...error.problems);
      break;
    case error instanceof RefusedError:
      lines.push(refusalText(error.refusal));
      break;
    case error instanceof Error:
      lines.push(error.message);
      break;
    default:
      lines.push(String(error));
  }
  console.error(errorNotice(lines.join("\n")));
  process.exit(1);
}

/** 找到项目根, 找不到就抛错 */
export function projectRoot(): string {
  return locateRoot(process.cwd());
}

/** 打开当前项目, 返回这条命令的上下文, 打不开就抛错 */
export function openProject(home: string): ProjectContext {
  openedRoot = projectRoot();
  return openProjectAt(openedRoot, home);
}
