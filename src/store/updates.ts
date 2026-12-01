// OTA: signed code packages through nsh/updater. The installed app (shell) and the code it runs are versioned apart.
import { platform, signal } from "nsh";
import { isAvailable as canRestart } from "nsh/desktop";
import { BackHandler } from "nsh/mobile";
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
  if (!takesPackages()) {
    log("development run or no package root: not checking");
    state.set({ kind: "current" });
    return;
  }
  state.set({ kind: "checking" });
  log("reading and verifying the manifest");
  try {
    const update = await checkForPackage();
    if (update) {
      log(`package ${update.version} / ${update.build} available`);
      state.set({ kind: "available", update });
    } else {
      log("no newer package");
      state.set({ kind: "current" });
    }
  } catch (error) {
    // A feed with nothing published yet (or taken down) answers 404: that is "no update", not a failure.
    if (/HTTP 404\b/.test(String((error as Error)?.message ?? error))) {
      log("nothing published on the channel");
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
/** What tapping Update will do here, said before it is tapped. */
export const installHint = () => (platform.os === "ios" ? "update.availableBodyIos" : "update.availableBody");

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
