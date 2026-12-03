// The desktop player's record: the station's cover as its label, turning only while sound plays and stopping where it
// is on a pause, as the phone's folded player does.
import { Animated, Canvas, type CanvasRenderingContext2D, cleanup, createAnimatedValue, Easing, effect, reduceMotion, token, View } from "nsh";
import type { Station } from "../../data/stations";
import { isOnAir } from "../../store/player";
import { loopRate, recordTurn, unseen } from "../../ui/motion";
import { StationArt } from "../stations/StationArt";

function drawGrooves(cx: CanvasRenderingContext2D, size: { width: number }) {
  const c = size.width / 2;
  cx.fillStyle = String(token("instrument"));
  cx.beginPath();
  cx.arc(c, c, c, 0, Math.PI * 2);
  cx.fill();
  cx.strokeStyle = String(token("instrument-line"));
  cx.lineWidth = 1;
  for (let r = c * 0.42; r < c - 4; r += 3) {
    cx.globalAlpha = 0.35 + 0.35 * Math.abs(Math.sin(r * 0.7));
    cx.beginPath();
    cx.arc(c, c, r, 0, Math.PI * 2);
    cx.stroke();
  }
  // The light catching the grooves: one soft arc, turning with the record.
  cx.globalAlpha = 0.18;
  cx.strokeStyle = String(token("instrument-foreground"));
  cx.lineWidth = c * 0.08;
  cx.lineCap = "round";
  cx.beginPath();
  cx.arc(c, c, c * 0.78, Math.PI * 1.08, Math.PI * 1.38);
  cx.stroke();
  cx.globalAlpha = 1;
}

/**
 * A record's angle in laps: it turns (one lap in `recordTurn`, at `loopRate.turn`) only while sound plays and stops
 * where it is; it rests in the background and, for `resting`, while something covers it.
 */
export function useRecordTurn(resting?: () => boolean) {
  const turn = createAnimatedValue(0);
  const rest = createAnimatedValue(0);
  let rested = 0;
  effect(() => {
    if (!isOnAir() || reduceMotion() || unseen() || resting?.()) return;
    const loop = Animated.loop(Animated.timing(turn, { toValue: 1, duration: recordTurn, easing: Easing.linear, frameRate: loopRate.turn }));
    loop.start();
    cleanup(() => {
      loop.stop();
      turn.getValue().then((lap) => {
        rested = (rested + lap) % 1;
        rest.set(rested);
        turn.set(0);
      });
    });
  });
  return turn.add(rest).mul(360);
}

export function Record(props: { station: Station; size: number }) {
  const angle = useRecordTurn();
  const label = Math.round(props.size * 0.4);
  return (
    <View
      class="items-center justify-center rounded-full shadow-xl"
      style={{ width: props.size, height: props.size, transform: [{ rotate: angle }] }}
      accessibilityElementsHidden
    >
      <Canvas style={{ position: "absolute", width: props.size, height: props.size }} draw={drawGrooves} />
      <StationArt station={props.station} size={label} radius="full" />
      <View class="absolute size-2 rounded-full bg-instrument" />
    </View>
  );
}
