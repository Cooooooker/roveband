// A new version on Discover: said when a check finds it, fetched only when the listener taps Update.
import { platform, Text, View } from "nsh";
import { t } from "nsh/i18n";
import { BackHandler } from "nsh/mobile";
import { quitApp } from "../../store/media";
import { appliesOnNextOpen, installHint, installUpdate, restartIntoUpdate, restartsInPlace, updateState } from "../../store/updates";
import { Button } from "../../ui/Button";

/** Leaving the app for a package already downloaded, where the platform allows it (iOS does not). */
export const applyAction = (): { label: string; run: () => void } | null => {
  if (restartsInPlace()) return { label: t("update.restart"), run: restartIntoUpdate };
  // Closing the activity alone can leave the process, and its old package, running.
  if (platform.os === "android") return { label: t("update.closeApp"), run: () => (appliesOnNextOpen() ? quitApp() : BackHandler.exitApp()) };
  return null;
};

export const applyHint = () =>
  restartsInPlace()
    ? t("update.hintRestart")
    : appliesOnNextOpen()
      ? t("update.hintNextOpen")
      : platform.os === "android"
        ? t("update.hintClose")
        : t("update.hintColdStart");

export function UpdateBar() {
  const copy = () => {
    const s = updateState();
    switch (s.kind) {
      case "available":
        return { title: t("update.availableTitle", { version: s.update.version }), body: t(installHint()) };
      case "downloading":
        return { title: t("update.downloading", { percent: Math.round(s.progress * 100) }), body: t("update.downloadingBody") };
      case "ready":
        return { title: t("update.ready", { version: s.update.version }), body: applyHint() };
      default:
        return null;
    }
  };
  const action = () => {
    const s = updateState();
    if (s.kind === "available") return <Button label={t("update.install")} variant="primary" size="sm" onPress={installUpdate} testID="install-update" />;
    if (s.kind === "ready") {
      const a = applyAction();
      return a ? <Button label={a.label} variant="primary" size="sm" onPress={a.run} testID="apply-update" /> : null;
    }
    return null;
  };
  return (
    <If when={copy()}>
      {(c) => (
        <View class="mb-3 flex-row items-center gap-3 rounded-(--radius-lg) border border-border bg-raised px-3.5 py-2.5" testID="update-bar">
          <View class="size-2 rounded-full bg-primary" />
          <View class="flex-1 gap-0.5">
            <Text class="text-sm font-semibold tabular-nums text-foreground">{c().title}</Text>
            <Text class="text-xs text-muted-foreground">{c().body}</Text>
          </View>
          {action()}
        </View>
      )}
    </If>
  );
}
