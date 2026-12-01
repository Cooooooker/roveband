// Short confirmations ("Added to favorites") from anywhere: `toast(text)`, shown by one <Toaster /> in the shell.
import { Overlay, safeArea, signal, Text } from "nsh";
import { Toast, type ToastEntry, ToastManager, ToastStack } from "nsh/base";

const manager = new ToastManager();
const shown = signal<ToastEntry[]>([]);
const expanded = signal(false);
let ticking: ReturnType<typeof setInterval> | undefined;
let count = 0;

const sync = () => shown.set(manager.visible(2));

function tick() {
  if (manager.advance(expanded()).changed) sync();
  if (manager.isEmpty()) {
    clearInterval(ticking);
    ticking = undefined;
  }
}

export function toast(text: string) {
  manager.push(`t${++count}`, text, { timeout: 1800 });
  sync();
  ticking ??= setInterval(tick, 50);
}

/** `bottomInset`: how far above the bottom edge toasts sit (above floating bars). */
export function Toaster(props: { bottomInset: number }) {
  return (
    <Overlay class="inset-x-0 bottom-0 items-center px-4" style={{ paddingBottom: safeArea().bottom + props.bottomInset, pointerEvents: "box-none" }}>
      <ToastStack
        placement="bottomCenter"
        class="w-72"
        onExpandedChange={(e) => expanded.set(e.expanded)}
        onCancel={() => {
          const newest = shown().filter((t) => t.status !== "ending").at(-1);
          if (newest) {
            manager.dismiss(newest.id);
            sync();
          }
        }}
      >
        <Each of={shown()} key={(t: ToastEntry) => t.id}>
          {(t) => (
            <Toast
              transitionStatus={t().status}
              accessibilityLabel={String(t().value)}
              onDismissRequest={() => {
                manager.dismiss(t().id);
                sync();
              }}
              class="items-center self-center rounded-(--radius) border border-border bg-raised-2 px-4 py-2.5 shadow-lg transition-all duration-200"
              startingClass="opacity-0 translate-y-2"
              endingClass="opacity-0 scale-95"
            >
              <Text class="text-xs text-foreground">{String(t().value)}</Text>
            </Toast>
          )}
        </Each>
      </ToastStack>
    </Overlay>
  );
}
