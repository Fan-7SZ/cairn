-- v4: Task 加实施方标记: task assign 写入, 退回待开始时清空; 人在做的和没标过的都存空
-- 不放 flags: 那张表没有存路径的列, 而且卡片推迟、挑选、退回时会清掉 Task 的全部标记
ALTER TABLE tasks ADD COLUMN assignee TEXT;
ALTER TABLE tasks ADD COLUMN worktree TEXT;
