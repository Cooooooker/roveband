// The desktop window's ground: a night sky with a glow where the page's main visual sits, and its stars (paper, without
// stars, in the light appearance).
import { Canvas, type CanvasRenderingContext2D, token, View } from "nsh";

/** The same stars at every size: positions are fractions of the window, from a fixed seed. */
const STARS = (() => {
  let seed = 7;
  const next = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  return Array.from({ length: 90 }, () => ({ x: next(), y: next() * 0.8, r: 0.5 + next() * 0.7, a: 0.15 + next() * 0.5 }));
})();

function drawStars(cx: CanvasRenderingContext2D, size: { width: number; height: number }) {
  cx.fillStyle = String(token("star"));
  for (const s of STARS) {
    cx.globalAlpha = s.a;
    cx.beginPath();
    cx.arc(s.x * size.width, s.y * size.height, s.r, 0, Math.PI * 2);
    cx.fill();
  }
  cx.globalAlpha = 1;
}

export function NightSky() {
  return (
    <View
      class="absolute inset-0"
      accessibilityElementsHidden
      style={{
        backgroundColor: String(token("background")),
        backgroundImage: `radial-gradient(70% 60% at 50% 30%, ${String(token("sky-glow"))} 0%, transparent 70%), linear-gradient(180deg, ${String(token("sky-top"))} 0%, ${String(token("background"))} 60%)`,
      }}
    >
      <Canvas style={{ flex: 1 }} draw={drawStars} />
    </View>
  );
}
