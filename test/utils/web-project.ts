import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { CardState, CardType } from "../../src/domain/card.ts";
import type { TaskAssignment, TaskState } from "../../src/domain/task.ts";
import type { VersionType } from "../../src/domain/version.ts";
import type { Ctx } from "../../src/services/context.ts";
import { rememberProject } from "../../src/services/web.ts";
import { createCard, createTask, createVersion } from "../../src/store/create.ts";
import { getRowById, updateCardAssignment } from "../../src/store/db/cards.ts";
import { type Db, openDb } from "../../src/store/db/db.ts";
import { type HistoryKind, listHistory } from "../../src/store/db/history.ts";
import { updateTaskAssignment } from "../../src/store/db/tasks.ts";
import { cairnPaths, globalDataPaths } from "../../src/store/paths.ts";
import { FAKE_ID, type FakeProject, fakeInit } from "./fake-init.ts";

// 网页能打开的临时项目, 和里面的卡片、Task、版本

/** 项目里一页的地址, 不给就是现状页 */
export const webUrl = (path = "") => `/${FAKE_ID}${path}`;

/** 搭一个临时项目, 记进最近打开, HOME 指到临时目录; cleanup 时还原 */
export function fakeWebProject() {
  const fake: FakeProject = fakeInit();
  const { root } = fake;
  const realHome = process.env.HOME;
  const home = join(fake.base, "home");
  process.env.HOME = home;
  mkdirSync(globalDataPaths(home).dir, { recursive: true });
  rememberProject(home, root);
  const db: Db = openDb(cairnPaths(root).db);
  const ctx: Ctx = { db, root, home };

  /** 把一张卡片直接改成这个状态, 不留状态历史 */
  const setCard = (id: string, state: CardState, version: string | null = null) =>
    db.prepare("UPDATE cards SET state = ?, version = ? WHERE id = ?").run(state, version, id);
  const setTask = (id: string, state: TaskState) =>
    db.prepare("UPDATE tasks SET state = ? WHERE id = ?").run(state, id);

  return {
    ...fake,
    home,
    db,
    ctx,
    setCard,
    setTask,
    /** 建一张停在这个状态的卡片, 走到版本里的状态时要给 version */
    card(
      state: CardState,
      {
        type = "story",
        title = "登录页改版",
        version,
      }: {
        type?: CardType;
        title?: string;
        version?: string;
      } = {},
    ): string {
      const id = createCard(db, root, { type, title });
      setCard(id, state, version);
      return id;
    },
    /** 在一张卡片下面建一个停在这个状态的 Task */
    task(cardId: string, state: TaskState, title = "搭页面"): string {
      const id = createTask(db, root, { cardId, title }, "en");
      setTask(id, state);
      return id;
    },
    version(type: VersionType = "y", goal = "登录好用", gates: string[] = []): string {
      return createVersion(db, root, { type, goal, gates }).id;
    },
    /** 标上谁在做 */
    assign(id: string, assignment: Pick<TaskAssignment, "assignee"> & Partial<TaskAssignment>) {
      const full = { result: null, worktree: null, ...assignment };
      if (id.startsWith("T")) updateTaskAssignment(db, id, full);
      else updateCardAssignment(db, id, full);
    },
    stateOf: (card: string): CardState => getRowById(db, card).state,
    /** 列出每次状态变化连同写的话 */
    historyOf: (kind: HistoryKind, id: string) =>
      listHistory(db, kind, id).map(
        ({ from_state, to_state, message }) => `${from_state} → ${to_state}: ${message}`,
      ),
    cleanup: () => {
      process.env.HOME = realHome;
      db.close();
      fake.cleanup();
    },
  };
}

export type WebProject = ReturnType<typeof fakeWebProject>;
