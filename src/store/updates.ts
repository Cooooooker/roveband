// OTA: signed code packages through nsh/updater. The installed app (shell) and the code it runs are versioned apart.
import { effect, lifecycle, platform, signal, Storage } from "nsh";
import { isAvailable as canRestart } from "nsh/desktop";
import type { TranslationKey } from "nsh/i18n";
import { BackHandler } from "nsh/mobile";
import { canQuit, quitApp } from "./media";
import { isPlaying } from "./player";
import {
  checkForPackage,
  downloadPackage,
  restartToPackage,
  runningPackage,
  shellInfo,
  type PackageUpdate,
} from "nsh/updater";

export type UpdateState =
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "current" }
  | { kind: "available"; update: PackageUpdate }
  | { kind: "downloading"; update: PackageUpdate; progress: number }
  | { kind: "ready"; update: PackageUpdate }
  | { kind: "error"; reason: TranslationKey };

const state = signal<UpdateState>({ kind: "idle" });
const CHECKED_KEY = "roveband.updateCheckedAt";
/** A check that answers at once still shows it checked: the button turns, then the answer comes. */
const CHECK_SHOWN_MS = 700;
const checkedAt = signal<number | null>(null);
Storage.getItem(CHECKED_KEY)
  .then((kept) => {
    const at = Number(kept);
    if (kept && Number.isFinite(at)) checkedAt.set(at);
  })
  .catch(() => {});

/** When the feed last answered, kept across launches. */
export const lastCheckedAt = () => checkedAt();

function checked() {
  const now = Date.now();
  checkedAt.set(now);
  Storage.setItem(CHECKED_KEY, String(now)).catch(() => {});
}

const shown = (since: number) => new Promise((resolve) => setTimeout(resolve, Math.max(0, CHECK_SHOWN_MS - (Date.now() - since))));

const log = (line: string) => console.info(`ota: ${line}`);

export const updateState = () => state();

function safeShell() {
  try {
    return shellInfo();
  } catch {
    return null;
  }
}

/** The installed app: its version and build, its NSH runtime, and whether it takes packages. */
export const shell = safeShell();

/** The code this run executes: an OTA package, or null for the code the app was built with. */
export function runningCode() {
  try {
    return runningPackage();
  } catch {
    return null;
  }
}

/** Whether the installed app was built to take signed packages (`updater.packages.roots`). */
export const takesPackages = () => !!shell?.packages;

/** Desktop apps restart into a package; phones run it from the next cold start. */
export const restartsInPlace = () => canRestart && platform.desktop;

// The runtime reports a download that broke off as "package refused: <the system's network error>", so the network
// is read first: a dropped TLS connection is not a package that failed verification.
const NETWORK = /fetch|network|timed out|timeout|connect|TLS|SSL|socket|offline|网络|網路|连接|連線|超时|逾時/i;
const isNetwork = (error: unknown) => NETWORK.test(String((error as Error)?.message ?? error));

function reason(error: unknown): TranslationKey {
  const text = String((error as Error)?.message ?? error);
  if (isNetwork(error)) return "update.networkFailed";
  if (text.includes("package refused")) return "update.refused";
  return "update.failed";
}

/** A download that breaks off on the network is tried again this many times, a little later each time. */
const DOWNLOAD_RETRIES = 2;

export async function checkForUpdates() {
  const now = state().kind;
  if (now === "checking" || now === "downloading") return;
  const since = Date.now();
  state.set({ kind: "checking" });
  if (!takesPackages()) {
    log("development run or no package root: not checking");
    await shown(since);
    state.set({ kind: "current" });
    return;
  }
  log("reading and verifying the manifest");
  try {
    const update = await checkForPackage();
    await shown(since);
    checked();
    if (update) {
      log(`package ${update.version} / ${update.build} available`);
      state.set({ kind: "available", update });
    } else {
      log("no newer package");
      state.set({ kind: "current" });
    }
  } catch (error) {
    await shown(since);
    // A feed with nothing published yet (or taken down) answers 404: that is "no update", not a failure.
    if (/HTTP 404\b/.test(String((error as Error)?.message ?? error))) {
      log("nothing published on the channel");
      checked();
      state.set({ kind: "current" });
      return;
    }
    console.warn("package check failed:", error);
    log(`check failed: ${String((error as Error)?.message ?? error)}`);
    state.set({ kind: "error", reason: reason(error) });
  }
}

/**
 * The listener's Update: downloads and verifies the package for the next open to run. The desktop restarts into it
 * at once. Phones that can quit (iOS shells from 1.1.20, Android from 1.1.21) do so as the app goes to the
 * background with nothing playing, where the system ends apps anyway; older Android shells close at once, older iOS
 * shells ask the listener to swipe the app away.
 */
const quits = signal(false);
canQuit().then((yes) => quits.set(yes));
export const appliesOnNextOpen = () => quits();
effect(() => {
  if (quits() && state().kind === "ready" && lifecycle() === "background" && !isPlaying()) {
    log("quitting in the background to run the package at the next open");
    quitApp();
  }
});

/** What tapping Update will do here, said before it is tapped. */
export const installHint = () =>
  quits() ? "update.availableBodyNextOpen" : platform.os === "ios" ? "update.availableBodyIos" : "update.availableBody";

export async function installUpdate() {
  await downloadUpdate();
  if (state().kind !== "ready") return;
  if (restartsInPlace()) await restartIntoUpdate();
  else if (platform.os === "android" && !quits()) BackHandler.exitApp();
}

async function downloadUpdate() {
  const current = state();
  if (current.kind !== "available") return;
  const update = current.update;
  state.set({ kind: "downloading", update, progress: 0 });
  log("downloading the package");
  for (let attempt = 0; ; attempt++) {
    try {
      await downloadPackage(({ received, total }) => {
        const size = total ?? update.size ?? 0;
        state.set({ kind: "downloading", update, progress: size ? Math.min(1, received / size) : 0 });
      });
      log("size, SHA-256 and signature verified");
      state.set({ kind: "ready", update });
      return;
    } catch (error) {
      log(`download failed: ${String((error as Error)?.message ?? error)}`);
      if (isNetwork(error) && attempt < DOWNLOAD_RETRIES) {
        await new Promise((resolve) => setTimeout(resolve, 2000 * (attempt + 1)));
        state.set({ kind: "downloading", update, progress: 0 });
        continue;
      }
      console.warn("package download failed:", error);
      state.set({ kind: "error", reason: reason(error) });
      return;
    }
  }
}

export async function restartIntoUpdate() {
  log("restarting into the package");
  try {
    await restartToPackage();
  } catch (error) {
    log(`could not restart now: ${String((error as Error)?.message ?? error)}`);
  }
}
