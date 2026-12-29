-- v3: 去掉 "待你过目" 标记: agent 代接收进待办池改由 box accept 的档位管, 不再打标记
-- FLAGS 去掉了 imported_by_agent, 库里残留的行读出来类型对不上, 所以删掉; flags 表和 delayed 标记不动
DELETE FROM flags WHERE flag = 'imported_by_agent';
