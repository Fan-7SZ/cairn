import box from "./box.ts";
import card from "./card.ts";
import common from "./common.ts";
import config from "./config.ts";
import epic from "./epic.ts";
import init from "./init.ts";
import pool from "./pool.ts";
import project from "./project.ts";
import skill from "./skill.ts";
import task from "./task.ts";
import version from "./version.ts";
import web from "./web.ts";

// 合起英文原文, 别的语言照它的形状写

const en = { common, card, box, pool, epic, task, version, project, config, init, skill, web };

export default en;

/** 把每个叶子换成 string */
type Strings<T> = { [K in keyof T]: T[K] extends string ? string : Strings<T[K]> };

/** 描述一种语言的译文: key 和英文原文一样, 叶子都是 string */
export type Resource = Strings<typeof en>;
