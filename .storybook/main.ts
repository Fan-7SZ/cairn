import type { StorybookConfig } from "@storybook/react-vite";
import type { Plugin } from "vite";

/** 和 cairn web 一样回答 /ping, 停掉 Storybook 就是连不上 */
const answerPing: Plugin = {
  name: "answer-ping",
  configureServer({ middlewares }) {
    middlewares.use("/ping", (_request, response) => {
      response.writeHead(204).end();
    });
  },
};

export default {
  stories: ["../src/web/app/**/*.stories.tsx"],
  addons: ["storybook-addon-pseudo-states"],
  framework: "@storybook/react-vite",
  core: { disableTelemetry: true },
  viteFinal: (config) => ({ ...config, plugins: [...(config.plugins ?? []), answerPing] }),
} satisfies StorybookConfig;
