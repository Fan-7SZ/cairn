-- v5: 卡片加谁在核的标记: card assign 写入, 离开确认中时清空; 没标过的存空
-- 不放 flags, 理由和 v4 一样: 卡片推迟、挑选、退回时会清掉那张表里的标记
-- tasks.assignee 从这一版起人在做的也存 (user), 列不用改; 原来存成空的不补
ALTER TABLE cards ADD COLUMN assignee TEXT;
