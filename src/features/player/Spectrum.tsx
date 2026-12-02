// The live spectrum: what the station plays now, from its own stream (store/tap). MP3 stations show their frequency
// bands as thin bars; streams that give only a level (AAC) show that level's last seconds moving left.
import { AnimatedValue, Canvas, type CanvasRenderingContext2D, cleanup, effect, Easing, reduceMotion, token, View } from "nsh";
import { BAND_COUNT, heardBands, heardLevels, streamFormat, watchSpectrum } from "../../store/tap";
import { isOnAir } from "../../store/player";
import { duration, unseen } from "../../ui/motion";
import { SpectrumDynamics } from "./spectrum-dynamics";

const FRAME_MS = 33;
/** Seconds between bars of the level history. */
const HISTORY_STEP = 0.08;
/** Seconds of stream each frame looks back over for its peaks. */
const PEAK_WINDOW = 0.045;
/** The bars' width in points: hairlines with round ends. */
const BAR = 2;

export function Spectrum(props: { height: number; testID?: string }) {
  const bars = Array.from({ length: BAND_COUNT }, () => new AnimatedValue(0));
  const shown = new Float32Array(BAND_COUNT);
  const input = new Float32Array(BAND_COUNT);
  const dynamics = new SpectrumDynamics(BAND_COUNT);
  let lastTick = 0;

  const tick = (dt: number) => {
    const have = heardBands(input, PEAK_WINDOW) || (streamFormat()?.codec === "aac" && heardLevels(input, HISTORY_STEP));
    const heights = dynamics.step(have ? input : null, dt);
    const still = reduceMotion();
    for (let i = 0; i < BAND_COUNT; i++) {
      if (Math.abs(heights[i] - shown[i]) < 0.003) continue;
      shown[i] = heights[i];
      // Native timing over one frame: the bars glide between updates instead of stepping at 30 Hz.
      if (still) bars[i].set(heights[i]);
      else bars[i].timing(heights[i], { duration: FRAME_MS, easing: Easing.linear });
    }
  };

  effect(() => {
    if (!isOnAir()) {
      dynamics.reset();
      shown.fill(0);
      for (const b of bars) b.timing(0, { duration: duration.slow, easing: Easing.out(Easing.cubic) });
      return;
    }
    // The tap stops behind the app too, so there is nothing to draw until it comes back.
    if (unseen()) return;
    cleanup(watchSpectrum());
    let frame = 0;
    const loop = (time: number) => {
      if (time - lastTick >= FRAME_MS - 2) {
        const dt = lastTick ? Math.min(0.1, (time - lastTick) / 1000) : FRAME_MS / 1000;
        lastTick = time;
        tick(dt);
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    cleanup(() => {
      cancelAnimationFrame(frame);
      lastTick = 0;
    });
  });

  const draw = (cx: CanvasRenderingContext2D, size: { width: number; height: number }) => {
    const pitch = (size.width - BAR) / (BAND_COUNT - 1);
    const mid = size.height / 2;
    const span = size.height - BAR;
    cx.fillStyle = String(token("primary"));
    for (let i = 0; i < BAND_COUNT; i++) {
      const v = bars[i];
      cx.beginPath();
      cx.roundRect(i * pitch, v.mul(-span / 2).add(mid - BAR / 2), BAR, v.mul(span).add(BAR), BAR / 2);
      cx.fill();
    }
  };

  return (
    <View style={{ height: props.height }} accessibilityElementsHidden testID={props.testID}>
      <Canvas style={{ flex: 1 }} draw={draw} />
    </View>
  );
}
