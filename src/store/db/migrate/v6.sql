-- v6: 卡片、Task 加核对的结果: 和 assignee 一起写、一起清; passed / failed, 空是没说结果
-- 版本加谁在核的标记和核对的结果, 没在核对的存空
ALTER TABLE cards ADD COLUMN check_result TEXT;
ALTER TABLE tasks ADD COLUMN check_result TEXT;
ALTER TABLE versions ADD COLUMN assignee TEXT;
ALTER TABLE versions ADD COLUMN check_result TEXT;
