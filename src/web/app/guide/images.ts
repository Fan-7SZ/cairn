import type { ThemedImage } from "../ui/guide.tsx";
import caseButtonDark from "./images/case-button-dark.png";
import caseButtonLight from "./images/case-button-light.png";
import caseNewCardDark from "./images/case-new-card-dark.png";
import caseNewCardLight from "./images/case-new-card-light.png";
import caseRefineDark from "./images/case-refine-dark.png";
import caseRefineLight from "./images/case-refine-light.png";
import caseReleasedDark from "./images/case-released-dark.png";
import caseReleasedLight from "./images/case-released-light.png";
import caseResultDark from "./images/case-result-dark.png";
import caseResultLight from "./images/case-result-light.png";
import caseTasksDark from "./images/case-tasks-dark.png";
import caseTasksDoneDark from "./images/case-tasks-done-dark.png";
import caseTasksDoneLight from "./images/case-tasks-done-light.png";
import caseTasksLight from "./images/case-tasks-light.png";
import caseVersionDark from "./images/case-version-dark.png";
import caseVersionLight from "./images/case-version-light.png";
import enConfirmDark from "./images/en/confirm-dark.png";
import enConfirmLight from "./images/en/confirm-light.png";
import enCriteriaDark from "./images/en/criteria-dark.png";
import enCriteriaLight from "./images/en/criteria-light.png";
import enFlowDark from "./images/en/flow-dark.svg";
import enFlowLight from "./images/en/flow-light.svg";
import enPickDark from "./images/en/pick-dark.png";
import enPickLight from "./images/en/pick-light.png";
import enSessionsDark from "./images/en/sessions-dark.svg";
import enSessionsLight from "./images/en/sessions-light.svg";
import enSpikeDark from "./images/en/spike-dark.png";
import enSpikeLight from "./images/en/spike-light.png";
import enTasksDark from "./images/en/tasks-dark.png";
import enTasksLight from "./images/en/tasks-light.png";
import enVersionDark from "./images/en/version-dark.png";
import enVersionLight from "./images/en/version-light.png";
import zhConfirmDark from "./images/zh-CN/confirm-dark.png";
import zhConfirmLight from "./images/zh-CN/confirm-light.png";
import zhCriteriaDark from "./images/zh-CN/criteria-dark.png";
import zhCriteriaLight from "./images/zh-CN/criteria-light.png";
import zhFlowDark from "./images/zh-CN/flow-dark.svg";
import zhFlowLight from "./images/zh-CN/flow-light.svg";
import zhPickDark from "./images/zh-CN/pick-dark.png";
import zhPickLight from "./images/zh-CN/pick-light.png";
import zhSessionsDark from "./images/zh-CN/sessions-dark.svg";
import zhSessionsLight from "./images/zh-CN/sessions-light.svg";
import zhSpikeDark from "./images/zh-CN/spike-dark.png";
import zhSpikeLight from "./images/zh-CN/spike-light.png";
import zhTasksDark from "./images/zh-CN/tasks-dark.png";
import zhTasksLight from "./images/zh-CN/tasks-light.png";
import zhVersionDark from "./images/zh-CN/version-dark.png";
import zhVersionLight from "./images/zh-CN/version-light.png";

// 使用文档的图, 每张浅色、深色各一份

/** 「一个完整的例子」的截图, 两种语言一样 */
export const caseImages = {
  newCard: { light: caseNewCardLight, dark: caseNewCardDark, width: 1460, height: 1152 },
  refine: { light: caseRefineLight, dark: caseRefineDark, width: 1460, height: 1762 },
  version: { light: caseVersionLight, dark: caseVersionDark, width: 1460, height: 896 },
  tasks: { light: caseTasksLight, dark: caseTasksDark, width: 1460, height: 356 },
  button: { light: caseButtonLight, dark: caseButtonDark, width: 1460, height: 384 },
  tasksDone: { light: caseTasksDoneLight, dark: caseTasksDoneDark, width: 1460, height: 768 },
  result: { light: caseResultLight, dark: caseResultDark, width: 1460, height: 614 },
  released: { light: caseReleasedLight, dark: caseReleasedDark, width: 1460, height: 1018 },
} satisfies Record<string, ThemedImage>;

/** 中文的示意图和截图 */
export const zhImages = {
  flow: { light: zhFlowLight, dark: zhFlowDark, width: 704, height: 196 },
  criteria: { light: zhCriteriaLight, dark: zhCriteriaDark, width: 1460, height: 1142 },
  spike: { light: zhSpikeLight, dark: zhSpikeDark, width: 1460, height: 730 },
  pick: { light: zhPickLight, dark: zhPickDark, width: 1460, height: 664 },
  tasks: { light: zhTasksLight, dark: zhTasksDark, width: 1460, height: 444 },
  confirm: { light: zhConfirmLight, dark: zhConfirmDark, width: 1460, height: 1378 },
  version: { light: zhVersionLight, dark: zhVersionDark, width: 1460, height: 1438 },
  sessions: { light: zhSessionsLight, dark: zhSessionsDark, width: 704, height: 258 },
} satisfies Record<string, ThemedImage>;

/** 英文的示意图和截图 */
export const enImages = {
  flow: { light: enFlowLight, dark: enFlowDark, width: 704, height: 196 },
  criteria: { light: enCriteriaLight, dark: enCriteriaDark, width: 1460, height: 1142 },
  spike: { light: enSpikeLight, dark: enSpikeDark, width: 1460, height: 730 },
  pick: { light: enPickLight, dark: enPickDark, width: 1460, height: 664 },
  tasks: { light: enTasksLight, dark: enTasksDark, width: 1460, height: 444 },
  confirm: { light: enConfirmLight, dark: enConfirmDark, width: 1460, height: 1378 },
  version: { light: enVersionLight, dark: enVersionDark, width: 1460, height: 1438 },
  sessions: { light: enSessionsLight, dark: enSessionsDark, width: 704, height: 258 },
} satisfies Record<string, ThemedImage>;
