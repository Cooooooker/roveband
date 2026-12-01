// How band energies become bar heights: each band follows its own recent range (as audioMotion-analyzer's and
// classic players' auto-gain do), so a quiet treble band moves as much as the bass, mixed with a shared scale that
// keeps the spectrum's shape. Bars jump up at once and fall quickly, like a meter.

/** How fast a band's top lets go and its floor rises, in dB a second: seconds of memory for its range. */
const TOP_FALL = 9;
const FLOOR_RISE = 5;
/** The narrowest range a band is stretched over, so near-silence does not flicker at full height. */
const MIN_RANGE = 12;
/** The shared scale: the loudest band sets its top over this many dB, letting go at SHARED_FALL a second. */
const SHARED_RANGE = 42;
const SHARED_FALL = 6;
/** How much of a bar's height comes from its own range rather than the shared scale. */
const OWN = 0.7;
/** Heights a bar falls per second. */
const FALL = 5.5;
/** Above 1 it keeps the bars low and lets peaks stand out. */
const CURVE = 1.35;

export class SpectrumDynamics {
  private readonly top: Float32Array;
  private readonly floor: Float32Array;
  private readonly height: Float32Array;
  private shared = -40;

  constructor(readonly count: number) {
    this.top = new Float32Array(count).fill(-40);
    this.floor = new Float32Array(count).fill(-60);
    this.height = new Float32Array(count);
  }

  /** Moves the bars on by `dt` seconds toward `db` (per band, dBFS) and returns their heights, 0..1. */
  step(db: Float32Array | null, dt: number): Float32Array {
    const h = this.height;
    const fall = FALL * dt;
    if (!db) {
      for (let i = 0; i < this.count; i++) h[i] = Math.max(0, h[i] - fall);
      return h;
    }
    let loudest = -80;
    for (let i = 0; i < this.count; i++) if (db[i] > loudest) loudest = db[i];
    this.shared = Math.max(loudest, this.shared - SHARED_FALL * dt, -60);
    for (let i = 0; i < this.count; i++) {
      const x = db[i];
      const top = (this.top[i] = Math.max(x, this.top[i] - TOP_FALL * dt));
      const floor = (this.floor[i] = Math.min(x, this.floor[i] + FLOOR_RISE * dt, top - MIN_RANGE));
      const own = (x - floor) / Math.max(MIN_RANGE, top - floor);
      const shared = (x - (this.shared - SHARED_RANGE)) / SHARED_RANGE;
      const v = OWN * own + (1 - OWN) * shared;
      const target = v <= 0 ? 0 : v >= 1 ? 1 : v ** CURVE;
      h[i] = Math.max(target, h[i] - fall);
    }
    return h;
  }

  reset() {
    this.height.fill(0);
  }
}
