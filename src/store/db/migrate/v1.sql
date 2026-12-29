-- v1: cairn.db 的初始结构
-- 整个文件在一个事务里执行, 不要在文件里写 BEGIN / COMMIT
-- 时间列都是 JS 写入的 ISO 字符串 (src/utils/time.ts 的 now()), 不用 SQL 的默认值
-- 0 / 1 的列是布尔值

-- id 是编号 (V1), 建了就不变; number 是版本号, 发布时写, 没发布为空; type 是 x / y / z
CREATE TABLE versions (
  id          TEXT PRIMARY KEY,
  number      TEXT UNIQUE,
  type        TEXT NOT NULL,
  released_at TEXT,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
) STRICT;

-- description 可空: 分组是跟着卡片自动建的, 描述由 --epic-desc 另外写
CREATE TABLE epics (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL UNIQUE,
  description TEXT,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
) STRICT;

-- type 可空: 你随手记进收件箱时可以不填, 过目时补; 进待办池前必须有值, 由状态机检查
CREATE TABLE cards (
  id            TEXT PRIMARY KEY,
  type          TEXT,
  state         TEXT NOT NULL,
  epic_id       TEXT REFERENCES epics (id),
  version       TEXT REFERENCES versions (id),
  product_bound INTEGER NOT NULL DEFAULT 0,
  locked        INTEGER NOT NULL DEFAULT 0,
  confirmed_on  TEXT,  -- 卡片commit 或者构建信息的记录
  dup_of        TEXT,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
) STRICT;

CREATE TABLE tasks (
  id         TEXT PRIMARY KEY,
  card_id    TEXT NOT NULL REFERENCES cards (id),
  state      TEXT NOT NULL,
  locked     INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE INDEX tasks_card_id ON tasks (card_id);

CREATE TABLE counters (
  kind TEXT PRIMARY KEY,
  next INTEGER NOT NULL
) STRICT;

-- 下面四张表的 object_id 可能是卡片也可能是 Task, 所以没有外键
CREATE TABLE flags (
  object_id  TEXT NOT NULL,
  flag       TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (object_id, flag)
) STRICT;

CREATE TABLE blocks (
  blocked_id TEXT NOT NULL,
  blocker_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (blocked_id, blocker_id)
) STRICT;

CREATE TABLE links (
  object_id  TEXT NOT NULL,
  target     TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (object_id, target)
) STRICT;

-- kind 说明 object_id 是什么: card / task / version
-- id 是 INTEGER PRIMARY KEY, 本身就自增; 不加 AUTOINCREMENT, 否则会多出一张 sqlite_sequence
CREATE TABLE history (
  id         INTEGER PRIMARY KEY,
  kind       TEXT NOT NULL,
  object_id  TEXT NOT NULL,
  from_state TEXT,
  to_state   TEXT NOT NULL,
  message    TEXT,
  at         TEXT NOT NULL
) STRICT;

CREATE INDEX history_object ON history (kind, object_id);

INSERT INTO counters (kind, next) VALUES ('card', 1), ('task', 1), ('epic', 1), ('version', 1);
