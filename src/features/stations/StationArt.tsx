// Generated cover art: each station gets a printed-poster motif in one of the art palettes (data colors).
import { Canvas, type CanvasRenderingContext2D, OffscreenCanvas, View } from "nsh";
import { ART_PALETTES, type Station } from "../../data/stations";

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Six motifs, drawn in a 240-unit box: rings, leaning ovals, bars, swells, turning frames, rays. */
function motif(cx: CanvasRenderingContext2D, kind: number, ink: string, hi: string, cy: number) {
  cx.lineCap = "round";
  switch (kind) {
    case 0:
      for (let j = 0; j < 10; j++) {
        cx.strokeStyle = j === 4 ? hi : ink;
        cx.globalAlpha = j === 4 ? 1 : 0.68;
        cx.lineWidth = j === 4 ? 5 : 1.4;
        cx.beginPath();
        cx.arc(148, cy, 16 + j * 13, 0, Math.PI * 2);
        cx.stroke();
      }
      cx.globalAlpha = 1;
      cx.strokeStyle = hi;
      cx.lineWidth = 3;
      cx.beginPath();
      cx.moveTo(20, cy);
      cx.lineTo(148, cy);
      cx.stroke();
      cx.fillStyle = ink;
      cx.beginPath();
      cx.arc(148, cy, 8, 0, Math.PI * 2);
      cx.fill();
      break;
    case 1:
      for (let j = 0; j < 7; j++) {
        cx.strokeStyle = j === 3 ? hi : ink;
        cx.lineWidth = j === 3 ? 5 : 1.5;
        cx.beginPath();
        cx.ellipse(28 + j * 27, cy, 25, 40 + (j % 3) * 14, -35 * (Math.PI / 180), 0, Math.PI * 2);
        cx.stroke();
      }
      cx.fillStyle = ink;
      cx.beginPath();
      cx.arc(196, cy - 40, 15, 0, Math.PI * 2);
      cx.fill();
      break;
    case 2:
      for (let j = 0; j < 12; j++) {
        const h = 25 + Math.sin(j * 1.65) ** 2 * 80;
        cx.fillStyle = j % 4 === 0 ? hi : ink;
        cx.fillRect(24 + j * 17, cy - h / 2, 8, h);
      }
      cx.strokeStyle = hi;
      cx.lineWidth = 1;
      cx.beginPath();
      cx.moveTo(12, cy);
      cx.lineTo(228, cy);
      cx.stroke();
      break;
    case 3:
      for (let j = 0; j < 6; j++) {
        cx.strokeStyle = j === 2 ? hi : ink;
        cx.lineWidth = j === 2 ? 8 : 2;
        cx.beginPath();
        cx.moveTo(j * 31, cy + 50);
        cx.quadraticCurveTo(30 + j * 28, cy - 95, 100 + j * 28, cy + 34);
        cx.stroke();
      }
      break;
    case 4:
      for (let j = 0; j < 8; j++) {
        cx.save();
        cx.translate(120, cy);
        cx.rotate((j * 9 * Math.PI) / 180);
        cx.strokeStyle = j === 4 ? hi : ink;
        cx.lineWidth = j === 4 ? 5 : 1.3;
        cx.strokeRect(-80 + j * 10, -52 + j * 5, 160 - j * 20, 104 - j * 10);
        cx.restore();
      }
      break;
    default:
      for (let j = 0; j < 8; j++) {
        cx.strokeStyle = j === 4 ? hi : ink;
        cx.lineWidth = j === 4 ? 5 : 1.4;
        cx.beginPath();
        cx.moveTo(12, cy - 65 + j * 14);
        cx.lineTo(100, cy - 18 + j * 4);
        cx.lineTo(228, cy - 62 + j * 15);
        cx.stroke();
      }
  }
  cx.globalAlpha = 1;
}

/** `s`'s cover colors: paper, ink and highlight. */
export const coverColors = (s: Station) => ART_PALETTES[hash(s.id) % ART_PALETTES.length];

/** Draws `s`'s cover into a square `side` points wide: on screen, and for the lock screen's artwork. */
function drawArt(cx: CanvasRenderingContext2D, s: Station, side: number) {
  const h = hash(s.id);
  const [paper, ink, hi] = coverColors(s);
  const k = side / 240;
  cx.save();
  cx.scale(k, k);
  cx.fillStyle = paper;
  cx.fillRect(0, 0, 240, 240);
  cx.strokeStyle = ink;
  cx.globalAlpha = 0.3;
  cx.lineWidth = 1;
  cx.strokeRect(12, 12, 216, 216);
  cx.globalAlpha = 1;
  cx.save();
  cx.beginPath();
  cx.rect(12, 12, 216, 216);
  cx.clip();
  motif(cx, (h >>> 4) % 6, ink, hi, 120);
  cx.restore();
  cx.fillStyle = ink;
  cx.font = "10px ui-monospace";
  cx.textAlign = "right";
  cx.fillText(s.countryCode, 222, 26);
  cx.restore();
}

const covers = new Map<string, Promise<Uint8Array | null>>();

/** A station's cover as a 480-pixel PNG, made once per station; null where the platform renders no offscreen canvas. */
export function coverPng(s: Station): Promise<Uint8Array | null> {
  let cover = covers.get(s.id);
  if (!cover) {
    const canvas = new OffscreenCanvas(240, 240);
    drawArt(canvas.getContext("2d"), s, 240);
    cover = canvas
      .convertToBlob({ scale: 2 })
      .then((blob) => blob.bytes())
      .catch(() => null);
    covers.set(s.id, cover);
  }
  return cover;
}

/** Square cover art. */
const RADIUS = { sm: "rounded-(--radius-sm)", md: "rounded-(--radius)", lg: "rounded-(--radius-lg)", xl: "rounded-(--radius-xl)", full: "rounded-full" } as const;

/** `full`: a disc, as a record or inside a capsule's round end. */
export function StationArt(props: { station: Station; size: number; radius?: "sm" | "md" | "lg" | "xl" | "full" }) {
  const draw = (cx: CanvasRenderingContext2D, size: { width: number; height: number }) => drawArt(cx, props.station, size.width);
  return (
    <View
      class={`overflow-hidden ${RADIUS[props.radius ?? "sm"]}`}
      style={{ width: props.size, height: props.size }}
      accessibilityElementsHidden
    >
      <Canvas style={{ width: props.size, height: props.size }} draw={draw} />
    </View>
  );
}
