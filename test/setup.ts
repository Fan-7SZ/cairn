import { initI18n } from "../src/utils/i18n.ts";

// 每个测试文件跑之前把语言固定成英文: 跑 cairn 用的环境从 process.env 来, 进程内、起子进程都跟着继承; 测试进程的翻译先设成英文
// 要测中文的用例在临时 HOME 里先写 .cairn_data/configure.json 为 {"language":"zh-CN"}

process.env.LANG = "en_US.UTF-8";
delete process.env.LC_ALL;
delete process.env.LC_MESSAGES;
// VS Code 的 vitest 插件固定带 FORCE_COLOR=1, 输出会多出颜色码; 要颜色的测试在自己文件里打开
delete process.env.FORCE_COLOR;
// GitHub Actions 设 CI=true, picocolors 看到它就打开颜色, Ink 看到它就不当成终端来画
delete process.env.CI;
initI18n("en");
