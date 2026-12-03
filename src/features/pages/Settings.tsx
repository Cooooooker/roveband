// Settings: appearance and language, updates, and the app, the code and the runtime it runs.
import { setTuningSounds, tuningSoundsOn } from "../../store/tuning-sound";
import { appInfo, type JSX, platform, Scroll, signal, Text, token, View } from "nsh";
import { Glass } from "../../ui/Glass";
import { DeskPage } from "../shell/DeskPage";
import RELEASE_NOTES from "../../../release-notes.json";
import { type Appearance, currentAppearance, setAppearance } from "../../store/library";
import {
  checkForUpdates,
  installHint,
  installUpdate,
  lastCheckedAt,
  runningCode,
  shell,
  takesPackages,
  updateState,
} from "../../store/updates";
import { Button } from "../../ui/Button";
import { ChoiceCards, Segmented, Select, Switch } from "../../ui/Controls";
import { isPhone } from "../../ui/motion";
import { Caption, Group, Mono, NavRow, ProgressBar, Row } from "../../ui/Surfaces";
import { LanguageSheet } from "./LanguageSheet";
import { useInsets } from "../shell/insets";
import { applyAction, applyHint } from "../shell/UpdateReady";
import { useMinute } from "../../store/weather";
import { noteScroll } from "../../store/scrolling";
import { t } from "nsh/i18n";
import { currentLanguage, type Language, languageChoices, languageLabel, setLanguage } from "../../store/language";

const appearances = () => [
  { value: "system", title: t("appearance.system") },
  { value: "dark", title: t("appearance.dark") },
  { value: "light", title: t("appearance.light") },
];

/** The translated notes of a version, else the line release-notes.json signed into its manifest. */
function notesOf(version: string, signed?: string | null): string | undefined {
  const key = `notes.${version}`;
  const text = t(key);
  return text.endsWith(key) ? (signed ?? (RELEASE_NOTES as Record<string, string>)[version]) : text;
}

const PLATFORM_NAMES: Record<string, string> = { ios: "iOS", android: "Android", macos: "macOS", windows: "Windows", linux: "Linux", web: "Web" };

/** `bare`: inside a desktop card, which draws the surface. */
function UpdateCard(props: { bare?: boolean }) {
  const minute = useMinute();
  /** How long ago the feed last answered, in the coarsest unit that fits. */
  const checkedAgo = () => {
    const at = lastCheckedAt();
    const kind = updateState().kind;
    if (!at || kind === "checking" || kind === "downloading") return null;
    const minutes = Math.max(0, Math.floor((minute() - at) / 60000));
    if (minutes < 1) return t("update.checkedJustNow");
    if (minutes < 60) return t("update.checkedMinutes", { count: minutes });
    const hours = Math.floor(minutes / 60);
    return hours < 24 ? t("update.checkedHours", { count: hours }) : t("update.checkedDays", { count: Math.floor(hours / 24) });
  };
  const code = () => runningCode();
  const version = () => code()?.version ?? appInfo().version ?? "1.0.0";
  const copy = () => {
    const s = updateState();
    switch (s.kind) {
      case "checking":
        return { title: t("update.checkingTitle"), body: t("update.checkingBody") };
      case "current":
        return {
          title: t("update.currentTitle"),
          body: takesPackages() ? t("update.currentBody") : t("update.currentBodyDev"),
        };
      case "available":
        return { title: t("update.availableTitle", { version: s.update.version }), body: t(installHint()) };
      case "downloading":
        return { title: t("update.downloadingTitle"), body: t("update.downloadingBody") };
      case "ready":
        return { title: t("update.ready", { version: s.update.version }), body: applyHint() };
      case "error":
        return { title: t("update.errorTitle"), body: t(s.reason) };
      default:
        return { title: t("update.idleTitle", { version: version() }), body: t("update.idleBody") };
    }
  };
  // The running code carries its own notes; a new package's come from the signed manifest.
  const runningNotes = () => notesOf(version());
  const nextNotes = () => {
    const s = updateState();
    return s.kind === "available" || s.kind === "downloading" || s.kind === "ready" ? (notesOf(s.update.version, s.update.notes?.trim()) ?? null) : null;
  };
  const nextVersion = () => {
    const s = updateState();
    return s.kind === "available" || s.kind === "downloading" || s.kind === "ready" ? s.update.version : "";
  };
  const action = () => {
    const s = updateState();
    if (s.kind === "available") return <Button label={t("update.install")} icon="update" variant="primary" onPress={installUpdate} testID="install-update" />;
    if (s.kind === "ready") {
      const a = applyAction();
      return a ? <Button label={a.label} icon="retry" variant="primary" onPress={a.run} testID="apply-update" /> : null;
    }
    return (
      <Button
        label={
          s.kind === "checking"
            ? t("update.checking")
            : s.kind === "downloading"
              ? t("update.downloading", { percent: Math.round(s.progress * 100) })
              : s.kind === "error"
                ? t("update.recheck")
                : t("update.check")
        }
        icon="update"
        variant="primary"
        busy={s.kind === "checking" || s.kind === "downloading"}
        disabled={s.kind === "checking" || s.kind === "downloading"}
        onPress={checkForUpdates}
        testID="check-updates"
      />
    );
  };
  return (
    <View class={props.bare ? "gap-1.5" : "gap-1.5 rounded-(--radius-lg) border border-border bg-raised p-4"} testID="update-card">
      <Text class="text-base font-semibold text-foreground">{copy().title}</Text>
      <Text class={`text-sm leading-relaxed ${updateState().kind === "error" ? "text-destructive" : "text-muted-foreground"}`}>{copy().body}</Text>
      <If when={checkedAgo()}>
        {(text) => (
          <Text class="text-xs text-muted-foreground" testID="update-checked">
            {text()}
          </Text>
        )}
      </If>
      {(() => {
        const s = updateState();
        return s.kind === "downloading" ? <ProgressBar value={s.progress} label={t("update.progress")} /> : null;
      })()}
      <View class="flex-row pt-2">{action()}</View>
      <If when={nextNotes()}>
        {(notes) => <Notes title={t("update.nextNotes", { version: nextVersion() })} text={notes()} />}
      </If>
      <If when={runningNotes()}>
        {(notes) => <Notes title={t("update.currentNotes", { version: version() })} text={notes()} />}
      </If>
    </View>
  );
}

function Notes(props: { title: string; text: string }) {
  return (
    <View class="mt-3 gap-1 border-t border-border pt-3">
      <Text class="text-xs font-medium text-muted-foreground">{props.title}</Text>
      <Text class="text-sm leading-relaxed text-foreground">{props.text}</Text>
    </View>
  );
}

/** A miniature of the desktop window in one appearance: its ground, the globe, the navigation and the player. */
function Preview(props: { appearance: Appearance }) {
  const ground = () =>
    props.appearance === "dark"
      ? { backgroundColor: String(token("preview-dark")) }
      : props.appearance === "light"
        ? { backgroundColor: String(token("preview-light")) }
        : { backgroundImage: `linear-gradient(105deg, ${token("preview-light")} 50%, ${token("preview-dark")} 50%)` };
  return (
    <View class="overflow-hidden rounded-(--radius) border border-border" style={{ height: 76, ...ground() }} accessibilityElementsHidden>
      <View class="absolute rounded-full bg-preview-chrome" style={{ left: 8, top: 18, width: 8, height: 40 }} />
      <View
        class="absolute rounded-full"
        style={{
          left: "50%",
          top: 10,
          width: 44,
          height: 44,
          marginLeft: -22,
          backgroundImage: `radial-gradient(circle at 38% 32%, ${token("preview-globe-lit")} 0%, ${token("preview-globe")} 70%)`,
        }}
      />
      <View class="absolute rounded-full bg-preview-chrome" style={{ left: 22, right: 8, bottom: 6, height: 8 }} />
    </View>
  );
}

/** A captioned glass card of the desktop's settings; its rows sit on the caption's edge. */
function Card(props: { title: string; children: JSX.Element }) {
  return (
    <Glass class="gap-1 pb-1 pt-3">
      <View class="px-3.5 pb-1">
        <Caption>{props.title}</Caption>
      </View>
      {props.children}
    </Glass>
  );
}

function DeskSettings(props: { shellLabel: string; codeLabel: string; runtimeLabel: string }) {
  return (
    <DeskPage eyebrow={`${t("app.name")} ${appInfo().version ?? ""}`} title={t("nav.settings")}>
      <Scroll class="flex-1" scrollbar={false} contentClass="flex-row items-start gap-4 pb-4" testID="settings">
        <View class="flex-1 gap-4">
          <Card title={t("settings.appearance")}>
            <View class="px-3.5 pb-3 pt-1">
              <ChoiceCards
                value={currentAppearance()}
                items={appearances().map((a) => ({ ...a, preview: <Preview appearance={a.value as Appearance} /> }))}
                onChange={(v) => setAppearance(v as Appearance)}
                label={t("settings.appearance")}
              />
            </View>
          </Card>
          <Card title={t("settings.preferences")}>
            <Row
              title={t("settings.language")}
              trailing={<Select value={currentLanguage()} items={languageChoices()} onChange={(v) => setLanguage(v as Language)} label={t("settings.language")} testID="language" />}
            />
            <Row
              title={t("settings.tuningSounds")}
              trailing={<Switch checked={tuningSoundsOn()} onChange={setTuningSounds} label={t("settings.tuningSounds")} testID="tuning-sounds" />}
              last
            />
          </Card>
        </View>
        <View class="flex-1 gap-4">
          <Card title={t("settings.updates")}>
            <View class="px-3.5 pb-3 pt-1">
              <UpdateCard bare />
            </View>
          </Card>
          <Card title={t("settings.about")}>
            <Row title={t("settings.shellVersion")} trailing={<Mono>{props.shellLabel}</Mono>} />
            <Row title={t("settings.code")} trailing={<Mono>{props.codeLabel}</Mono>} testID="running-code" />
            <Row title={t("settings.runtime")} trailing={<Mono>{props.runtimeLabel}</Mono>} />
            <Text class="px-3.5 pb-3 pt-2 text-xs leading-relaxed text-muted-foreground">{t("settings.credits")}</Text>
          </Card>
        </View>
      </Scroll>
    </DeskPage>
  );
}

export function Settings() {
  const insets = useInsets();
  const code = () => runningCode();
  const languageSheet = signal(false);
  const shellLabel = () => `${shell?.version ?? appInfo().version ?? "—"} (${shell?.build ?? appInfo().build ?? "—"})`;
  const codeLabel = () => {
    const c = code();
    return c ? `${c.version} (${c.build}) · OTA` : `${appInfo().version ?? "—"} (${appInfo().build ?? "—"}) · ${t("settings.builtIn")}`;
  };
  const runtimeLabel = () => `NSH ${shell?.nshVersion ?? "—"} · ${PLATFORM_NAMES[platform.os] ?? platform.os}`;
  if (!isPhone) return <DeskSettings shellLabel={shellLabel()} codeLabel={codeLabel()} runtimeLabel={runtimeLabel()} />;
  return (
    <>
      <Scroll class="flex-1" contentClass={insets.contentClass} scrollbar={false} onScroll={noteScroll} testID="settings">
        <View class="gap-6" style={{ maxWidth: 620 }}>
          <Section title={t("settings.preferences")}>
            <Group>
              <Row
                title={t("settings.appearance")}
                trailing={<Segmented value={currentAppearance()} items={appearances()} onChange={(v) => setAppearance(v as Appearance)} label={t("settings.appearance")} />}
              />
              <If
                when={isPhone}
                else={
                  <Row
                    title={t("settings.language")}
                    trailing={<Select value={currentLanguage()} items={languageChoices()} onChange={(v) => setLanguage(v as Language)} label={t("settings.language")} testID="language" />}
                  />
                }
              >
                <NavRow title={t("settings.language")} value={languageLabel()} onPress={() => languageSheet.set(true)} testID="language" />
              </If>
              <Row
                title={t("settings.tuningSounds")}
                trailing={<Switch checked={tuningSoundsOn()} onChange={setTuningSounds} label={t("settings.tuningSounds")} testID="tuning-sounds" />}
                last
              />
            </Group>
          </Section>

          <Section title={t("settings.updates")}>
            <UpdateCard />
          </Section>

          <Section title={t("settings.about")}>
            <Group>
              <Row title={t("settings.shellVersion")} trailing={<Mono>{shellLabel()}</Mono>} />
              <Row title={t("settings.code")} trailing={<Mono>{codeLabel()}</Mono>} testID="running-code" />
              <Row title={t("settings.runtime")} trailing={<Mono>{runtimeLabel()}</Mono>} last />
            </Group>
            <Text class={`text-xs leading-relaxed text-muted-foreground ${isPhone ? "px-4" : "px-3.5"}`}>{t("settings.credits")}</Text>
          </Section>
        </View>
        <View style={{ height: insets.bottom() }} />
      </Scroll>
      <LanguageSheet open={languageSheet()} onOpenChange={(open) => languageSheet.set(open)} />
    </>
  );
}

/** A captioned block of the page: the caption sits on the rows' text edge. */
function Section(props: { title: string; children: JSX.Element }) {
  return (
    <View class="gap-2">
      <View class={isPhone ? "px-4" : "px-3.5"}>
        <Caption>{props.title}</Caption>
      </View>
      {props.children}
    </View>
  );
}
