-- v2: 版本加 verified_at: version verify -y 写入时间, verify -n 清空; 发布前必须有值
-- 和 released_at 一样只能经命令改, 所以在库里, 不在 version.json
ALTER TABLE versions ADD COLUMN verified_at TEXT;
