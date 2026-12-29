import type { Resource } from "../en/index.ts";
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

// 合起中文译文

export default {
  common,
  card,
  box,
  pool,
  epic,
  task,
  version,
  project,
  config,
  init,
  skill,
  web,
} satisfies Resource;
