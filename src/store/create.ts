import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import type { CardType } from "../domain/card.ts";
import { handoffSections } from "../domain/task.ts";
import type { VersionType } from "../domain/version.ts";
import type { Language } from "../utils/i18n.ts";
import { now } from "../utils/time.ts";
import type { Db } from "./db/db.ts";
import { initDb } from "./db/db.ts";
import { nextId } from "./db/ids.ts";
import { insertVersion } from "./db/versions.ts";
import { cairnPaths, cardPaths, taskPaths, versionPaths } from "./paths.ts";
import { writeCard } from "./schemas/card.ts";
import { writeGates, writeGateTemplate } from "./schemas/gates.ts";
import { writeProject } from "./schemas/project.ts";
import { writeTask } from "./schemas/task.ts";
import { writeVersion } from "./schemas/version.ts";

// 新建 .cairn/ 和里面的卡片、Task、分组、版本

type NewProject = {
  /** 项目 id */
  id: string;
  title: string;
  description: string;
};

/** 新建 .cairn/ 和里面的固定文件, 已存在就抛错 */
export function createCairnDir(root: string, project: NewProject): void {
  const paths = cairnPaths(root);
  mkdirSync(paths.dir);
  writeFileSync(paths.gitignore, "*\n");
  mkdirSync(paths.cards);
  mkdirSync(paths.versions);
  initDb(paths.db).close();
  writeProject(paths.project, { ...project, materials: [] });
  writeGateTemplate(paths.gateTemplate, []);
}

type NewCard = {
  title: string;
  /** 卡片类型 */
  type?: CardType;
  /** 所属分组的编号 */
  epicId?: string;
  /** 卡片描述 */
  description?: string;
  /** 新卡片的初始状态 */
  state?: "inbox" | "pool";
};

/** 新建一张卡片, 返回编号 */
export function createCard(db: Db, root: string, card: NewCard): string {
  const insert = db.prepare(
    `INSERT INTO cards (id, type, state, epic_id, product_bound, locked, created_at, updated_at)
     VALUES (?, ?, ?, ?, 0, 0, ?, ?)`,
  );
  const create = db.transaction(() => {
    const id = nextId(db, "card");
    const time = now();
    insert.run(id, card.type ?? null, card.state ?? "inbox", card.epicId ?? null, time, time);
    const paths = cardPaths(root, id);
    try {
      mkdirSync(paths.dir);
      writeCard(
        paths.json,
        card.description === undefined
          ? { title: card.title }
          : { title: card.title, description: card.description },
      );
    } catch (error) {
      rmSync(paths.dir, { recursive: true, force: true });
      throw error;
    }
    return id;
  });
  return create.immediate();
}

type NewTask = {
  cardId: string;
  title: string;
  description?: string;
};

/** 生成交接单模板的全文, 段标题按项目语言 */
function handoffTemplate(id: string, title: string, language: Language): string {
  const parts = [`# ${id} ${title}`, ...handoffSections(language).map((h) => `## ${h}`)];
  return `${parts.join("\n\n")}\n`;
}

/** 新建一个 Task, 交接单模板按项目语言写, 返回编号 */
export function createTask(db: Db, root: string, task: NewTask, language: Language): string {
  const insert = db.prepare(
    `INSERT INTO tasks (id, card_id, state, locked, created_at, updated_at)
     VALUES (?, ?, 'todo', 0, ?, ?)`,
  );
  const create = db.transaction(() => {
    const id = nextId(db, "task");
    const time = now();
    insert.run(id, task.cardId, time, time);
    const paths = taskPaths(root, task.cardId, id);
    try {
      mkdirSync(paths.dir, { recursive: true });
      writeTask(paths.json, {
        title: task.title,
        ...(task.description === undefined ? {} : { description: task.description }),
      });
      writeFileSync(paths.handoff, handoffTemplate(id, task.title, language));
    } catch (error) {
      rmSync(paths.dir, { recursive: true, force: true });
      throw error;
    }
    return id;
  });
  return create.immediate();
}

/** 新建一个分组, 返回编号 */
export function createEpic(db: Db, name: string, description?: string): string {
  const insert = db.prepare(
    "INSERT INTO epics (id, name, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
  );
  const create = db.transaction(() => {
    const id = nextId(db, "epic");
    const time = now();
    insert.run(id, name, description ?? null, time, time);
    return id;
  });
  return create.immediate();
}

type NewVersion = {
  type: VersionType;
  /** 目标, 没写就不写 goal 这个键 */
  goal?: string;
  /** 检查点清单 */
  gates: string[];
};

/** 新建一个版本, 返回编号和 version.json 的路径 */
export function createVersion(
  db: Db,
  root: string,
  version: NewVersion,
): { id: string; json: string } {
  const create = db.transaction(() => {
    const id = nextId(db, "version");
    insertVersion(db, id, version.type);
    const vp = versionPaths(root, id);
    try {
      mkdirSync(vp.dir);
      writeVersion(vp.json, version.goal === undefined ? {} : { goal: version.goal });
      writeGates(
        vp.gates,
        version.gates.map((item) => ({ item, check: false })),
      );
    } catch (error) {
      rmSync(vp.dir, { recursive: true, force: true });
      throw error;
    }
    return { id, json: vp.json };
  });
  return create.immediate();
}
