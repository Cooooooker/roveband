// OTA: signed code packages through nsh/updater. The installed app (shell) and the code it runs are versioned apart.
import { effect, lifecycle, platform, signal, Storage } from "nsh";
import { isAvailable as canRestart } from "nsh/desktop";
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
  | { kind: "error"; reason: string };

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

function reason(error: unknown): string {
  const text = String((error as Error)?.message ?? error);
  if (text.includes("package refused")) return "update.refused";
  if (/fetch|network|timed out|connect/i.test(text)) return "update.networkFailed";
  return "update.failed";
}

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
 * The listener's Update: downloads and verifies the package, then leaves the app so the next open runs it. The
 * desktop restarts into it at once; Android closes; iOS forbids an app to quit itself, so it stays ready and says
 * to swipe the app away.
 */
// iOS shells from 1.1.20 quit for a ready package as the app goes to the background with nothing playing, where iOS
// ends apps anyway; the next open runs it. Older shells still ask the listener to swipe the app away.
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
  platform.os !== "ios" ? "update.availableBody" : quits() ? "update.availableBodyNextOpen" : "update.availableBodyIos";

export async function installUpdate() {
  await downloadUpdate();
  if (state().kind !== "ready") return;
  if (restartsInPlace()) await restartIntoUpdate();
  else if (platform.os === "android") BackHandler.exitApp();
}

async function downloadUpdate() {
  const current = state();
  if (current.kind !== "available") return;
  const update = current.update;
  state.set({ kind: "downloading", update, progress: 0 });
  log("downloading the package");
  try {
    await downloadPackage(({ received, total }) => {
      const size = total ?? update.size ?? 0;
      state.set({ kind: "downloading", update, progress: size ? Math.min(1, received / size) : 0 });
    });
    log("size, SHA-256 and signature verified");
    state.set({ kind: "ready", update });
  } catch (error) {
    console.warn("package download failed:", error);
    log(`download failed: ${String((error as Error)?.message ?? error)}`);
    state.set({ kind: "error", reason: reason(error) });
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
