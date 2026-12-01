// Shuffle: spin the world and let it land somewhere. On the phone it is a tuning knob drawn from the app icon's
// arcs; turning it spins the globe a full lap before it settles on a random city.
import { Canvas, type CanvasRenderingContext2D, createAnimatedValue, platform, reduceMotion, Text, token, View } from "nsh";
import { Button as BaseButton } from "nsh/base";
import { Haptics } from "nsh/mobile";
import { tuningBand } from "../../store/band";
import { currentStation, playStation } from "../../store/player";
import { Button } from "../../ui/Button";
import { easing, touch } from "../../ui/motion";
import { requestSpin, SPIN_MS } from "./spin";
import { t } from "nsh/i18n";

export function pickRandom() {
  const others = tuningBand().filter((s) => s.id !== currentStation().id);
  if (!others.length) return;
  requestSpin();
  playStation(others[Math.floor(Math.random() * others.length)]);
}

const KNOB = 46;

/** The knob face: a fixed bezel of ticks, and the icon's three amber arcs on a dark dial (drawn separately so it turns). */
function drawBezel(cx: CanvasRenderingContext2D, size: { width: number }) {
  const c = size.width / 2;
  cx.fillStyle = token("atlas-disc");
  cx.beginPath();
  cx.arc(c, c, c, 0, Math.PI * 2);
  cx.fill();
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2 - Math.PI / 2;
    const major = i % 6 === 0;
    cx.strokeStyle = major ? token("atlas-target") : token("atlas-knob-tick");
    cx.lineWidth = major ? 1.4 : 1;
    cx.beginPath();
    cx.moveTo(c + Math.cos(a) * (c - 1.5), c + Math.sin(a) * (c - 1.5));
    cx.lineTo(c + Math.cos(a) * (c - (major ? 5 : 3.5)), c + Math.sin(a) * (c - (major ? 5 : 3.5)));
    cx.stroke();
  }
}

function drawDial(cx: CanvasRenderingContext2D, size: { width: number }) {
  const c = size.width / 2;
  const face = cx.createRadialGradient(c - 5, c - 6, 2, c, c, c - 6);
  face.addColorStop(0, token("atlas-knob-face-hi"));
  face.addColorStop(1, token("atlas-knob-face"));
  cx.fillStyle = face;
  cx.beginPath();
  cx.arc(c, c, c - 7, 0, Math.PI * 2);
  cx.fill();
  // The app icon's arcs: open toward the pointer, the pointer reaching in from the left.
  cx.strokeStyle = token("atlas-target");
  cx.lineCap = "round";
  cx.lineWidth = 2.2;
  const open = 0.62;
  for (const r of [11, 7, 3]) {
    cx.beginPath();
    cx.arc(c, c, r, Math.PI + open, Math.PI - open + Math.PI * 2);
    cx.stroke();
  }
  cx.beginPath();
  cx.moveTo(c - 13, c);
  cx.lineTo(c - 6, c);
  cx.stroke();
}

function ShuffleKnob() {
  const turn = createAnimatedValue(0);
  let turns = 0;
  const spin = () => {
    if (platform.os !== "web") Haptics.impact("light");
    turns += 1;
    if (reduceMotion()) turn.set(turns * 900);
    else turn.timing(turns * 900, { duration: SPIN_MS, easing: easing.enter });
    pickRandom();
    if (platform.os !== "web") setTimeout(() => Haptics.selection(), reduceMotion() ? 0 : SPIN_MS);
  };
  return (
    <BaseButton
      onPress={spin}
      accessibilityLabel={t("shuffle.label")}
      testID="random-play"
      class="items-center gap-1 transition-transform duration-150 active:scale-[0.94] motion-reduce:active:scale-100 focus-visible:ring-2 focus-visible:ring-ring rounded-full"
      style={{ minWidth: touch, minHeight: touch }}
    >
      <View style={{ width: KNOB, height: KNOB }}>
        <Canvas style={{ position: "absolute", width: KNOB, height: KNOB }} draw={drawBezel} />
        <View style={{ position: "absolute", width: KNOB, height: KNOB, transform: [{ rotate: turn }] }}>
          <Canvas style={{ width: KNOB, height: KNOB }} draw={drawDial} />
        </View>
      </View>
      <Text class="font-mono text-[10px] tracking-[0.2em] text-muted-foreground">{t("shuffle.knob")}</Text>
    </BaseButton>
  );
}

/** The phone gets the knob; the desktop's instrument panel keeps a labeled control beside Directory. */
export function RandomTuneButton(props: { framed: boolean }) {
  if (!props.framed) return <ShuffleKnob />;
  return <Button label={t("shuffle.button")} icon="shuffle" variant="instrument" size="sm" onPress={pickRandom} testID="random-play" />;
}
