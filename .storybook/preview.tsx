import type { Preview } from "@storybook/react-vite";
import { initI18n } from "#core/utils/i18n.ts";
import "../src/web/app/app.css";

export default {
  globalTypes: {
    theme: {
      toolbar: {
        title: "深浅色",
        icon: "mirror",
        items: [
          { value: "light", title: "浅色" },
          { value: "dark", title: "深色" },
        ],
        dynamicTitle: true,
      },
    },
    language: {
      toolbar: {
        title: "语言",
        icon: "globe",
        items: [
          { value: "zh-CN", title: "中文" },
          { value: "en", title: "English" },
        ],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: { theme: "light", language: "zh-CN" },
  decorators: [
    (Story, { globals }) => {
      const { theme, language } = globals;
      document.documentElement.classList.toggle("dark", theme === "dark");
      document.documentElement.lang = language;
      initI18n(language);
      // 换语言时整个重新挂载, 组件里存下的文字也跟着换
      return <Story key={language} />;
    },
  ],
} satisfies Preview;
