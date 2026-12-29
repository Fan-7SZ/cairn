import { existsSync, readdirSync, readFileSync } from "node:fs";
import Database from "better-sqlite3";
import { t } from "../../utils/i18n.ts";

export type Db = Database.Database;

// 指向迁移 SQL 文件所在的目录
const MIGRATE_DIR = new URL("./migrate/", import.meta.url);

type Migration = { version: number; sql: string };

/** 打开或新建数据库并设好 pragma */
export function openDb(file: string): Db {
  const db = new Database(file);
  db.pragma("busy_timeout = 5000");
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  return db;
}

/** 读出按版本号排好的迁移, 缺号就抛错 */
function loadMigrations(): Migration[] {
  // readdirSync 给的是文件名: ["v1.sql", "v2.sql", ".DS_Store"]
  // 正则 exec 命中时 match[0] 是整个文件名, match[1] 是括号里捕获的数字; 没命中是 null
  const found = readdirSync(MIGRATE_DIR)
    .map((name) => /^v(\d+)\.sql$/.exec(name))
    .filter((match) => match !== null)
    .map((match) => ({ version: Number(match[1]), name: match[0] }))
    .sort((a, b) => a.version - b.version);
  // 到这里: [{ version: 1, name: "v1.sql" }, { version: 2, name: "v2.sql" }]

  // 排好序后下标 i 的版本号应该正好是 i + 1
  found.forEach((m, i) => {
    if (m.version !== i + 1) {
      throw new Error(t("common.store.missingMigration", { version: i + 1 }));
    }
  });

  // 这时才读文件内容
  return found.map((m) => ({
    version: m.version,
    sql: readFileSync(new URL(m.name, MIGRATE_DIR), "utf8"),
  }));
}

/** 把数据库升到最新结构, 库比代码新就抛错 */
export function migrate(db: Db): void {
  const current = db.pragma("user_version", { simple: true }) as number;
  const migrations = loadMigrations();
  const latest = migrations.length;

  if (current > latest) {
    throw new Error(t("common.store.schemaTooNew", { current, latest }));
  }

  for (const m of migrations.slice(current)) {
    db.transaction(() => {
      db.exec(m.sql);
      db.pragma(`user_version = ${m.version}`);
    })();
  }
}

/** 打开或新建数据库并升到最新结构 */
export function initDb(file: string): Db {
  const db = openDb(file);
  try {
    migrate(db);
  } catch (error) {
    db.close();
    throw error;
  }
  return db;
}

/** 打开已有的 cairn.db 并升到最新结构, 文件不在就抛错 */
export function openProjectDb(file: string): Db {
  if (!existsSync(file)) {
    throw new Error(t("common.store.databaseNotFound", { file }));
  }
  return initDb(file);
}
