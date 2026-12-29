import { t } from "#core/utils/i18n.ts";
import type { DialogControl } from "../submit.ts";
import { Alert, AlertText } from "../ui/alert.tsx";
import { Button } from "../ui/button.tsx";
import { DialogBody, DialogTitle } from "../ui/dialog.tsx";
import { List, ListItem, ListItemStack } from "../ui/list.tsx";
import { Body, TextWithCode } from "../ui/text.tsx";
import { dialogOf } from "./action-dialog.tsx";
import { showDone } from "./toasts.tsx";

// 开始核对的弹框, 卡片、Task、版本共用

type StartCheckProps = {
  control: DialogControl;
  id: string;
  /** 在 agent 里用的命令 */
  command: string;
  /** 上次提交时变了的那一句, 没变是 undefined */
  warning: string | undefined;
  /** 选了自己核对 */
  onStart: () => void;
};

async function copyCommand(command: string) {
  await navigator.clipboard.writeText(command);
  showDone(t("web.toast.commandCopied"));
}

function StartCheckContent({
  control: { refused },
  id,
  command,
  warning,
  onStart,
}: StartCheckProps) {
  return (
    <>
      <DialogTitle>{t("web.dialog.startCheck.title", { id })}</DialogTitle>
      <DialogBody>
        {refused !== undefined && (
          <Alert variant="destructive">
            <AlertText>{refused}</AlertText>
          </Alert>
        )}
        {warning !== undefined && (
          <Alert variant="warning">
            <AlertText>{warning}</AlertText>
          </Alert>
        )}
        <List>
          <ListItem>
            <ListItemStack>
              <Body strong>{t("web.dialog.startCheck.agent")}</Body>
              <Body>
                <TextWithCode tone="muted">
                  {t("web.dialog.startCheck.command", { command })}
                </TextWithCode>
              </Body>
            </ListItemStack>
            <Button variant="outline" onClick={() => copyCommand(command)}>
              {t("web.dialog.startCheck.copy")}
            </Button>
          </ListItem>
          <ListItem>
            <ListItemStack>
              <Body strong>{t("web.dialog.startCheck.self")}</Body>
              <Body tone="muted">{t("web.dialog.startCheck.selfHint")}</Body>
            </ListItemStack>
            <Button variant="outline" onClick={onStart}>
              {t("web.dialog.startCheck.start")}
            </Button>
          </ListItem>
        </List>
      </DialogBody>
    </>
  );
}

/** 画选交给谁核的弹框: 交给 agent 只复制命令, 不标记, 由它开始时自己标 */
export const StartCheckDialog = dialogOf(StartCheckContent, { hasFields: false, size: "large" });
