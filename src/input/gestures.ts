// Từ khung xương ra động tác. Hàm thuần, không đụng tới camera hay DOM.
// Toạ độ: x đã lật gương, x và y cùng đơn vị (chiều cao khung hình), y tăng xuống dưới.

import type { Lane } from '../config';

export interface PoseSample {
  t: number; // mili giây
  x: number; // giữa thân
  shoulderY: number;
  hipY: number;
  torso: number; // khoảng cách vai - hông
  handsUp: boolean;
}

export interface Baseline {
  x: number;
  shoulderY: number;
  hipY: number;
  torso: number;
}

export interface GestureState {
  lane: Lane;
  jump: boolean; // true đúng một lần cho mỗi cú nhảy
  crouch: boolean;
  lift: number;
  drop: number;
  offset: number;
}

// Các ngưỡng tính theo chiều dài thân của bé. Chỉnh ở đây nếu nhận diện chưa hợp.
export const GESTURE = {
  jumpLift: 0.18,
  jumpRise: 0.07, // phải lên nhanh cỡ này trong jumpRiseMs, để bước lại gần camera không thành nhảy
  jumpRiseMs: 130,
  jumpRearm: 0.09,
  jumpCooldownMs: 450,
  crouchOn: 0.35,
  crouchOff: 0.2,
  laneOn: 0.6,
  laneOff: 0.35,
  /** Không ai lơ lửng lâu thế này: coi như bé đã đổi chỗ đứng */
  stuckAirMs: 1200,
  stuckCrouchMs: 4000,
  driftMs: 3000,
};

const median = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1];

/** Chờ bé đứng yên đủ lâu rồi lấy mốc */
export class Calibrator {
  private samples: PoseSample[] = [];
  constructor(private holdMs = 2000) {}

  /** 0..1 */
  progress = 0;

  reset() {
    this.samples = [];
    this.progress = 0;
  }

  add(s: PoseSample): Baseline | null {
    this.samples.push(s);
    const ref = this.samples[0];
    const moved =
      Math.abs(s.x - ref.x) > ref.torso * 0.2 ||
      Math.abs(s.shoulderY - ref.shoulderY) > ref.torso * 0.12 ||
      Math.abs(s.torso - ref.torso) > ref.torso * 0.2;
    if (moved) {
      this.samples = [s];
      this.progress = 0;
      return null;
    }
    this.progress = Math.min(1, (s.t - ref.t) / this.holdMs);
    if (this.progress < 1 || this.samples.length < 8) return null;
    const of = (k: 'x' | 'shoulderY' | 'hipY' | 'torso') => median(this.samples.map((p) => p[k]));
    return { x: of('x'), shoulderY: of('shoulderY'), hipY: of('hipY'), torso: of('torso') };
  }
}

export class GestureDetector {
  private base: Baseline;
  private lane: Lane = 1;
  private crouch = false;
  private crouchFrames = 0;
  private crouchSince = 0;
  private armed = true;
  private airSince = 0;
  private lastJump = -Infinity;
  private history: { t: number; lift: number }[] = [];
  private lastT = 0;

  constructor(baseline: Baseline) {
    this.base = { ...baseline };
  }

  update(s: PoseSample): GestureState {
    const b = this.base;
    const G = GESTURE;
    const shoulderRise = (b.shoulderY - s.shoulderY) / b.torso;
    const hipRise = (b.hipY - s.hipY) / b.torso;
    // Giơ tay chỉ nâng vai, không nâng hông: lấy giá trị nhỏ hơn
    const lift = Math.min(shoulderRise, hipRise);
    const drop = -shoulderRise;
    const offset = (s.x - b.x) / b.torso;

    // --- Nhảy ---
    this.history.push({ t: s.t, lift });
    while (this.history.length > 2 && s.t - this.history[0].t > G.jumpRiseMs) this.history.shift();
    const rise = lift - Math.min(...this.history.map((h) => h.lift));
    let jump = false;
    if (lift < G.jumpRearm) {
      this.armed = true;
      this.airSince = 0;
    } else if (!this.airSince) this.airSince = s.t;
    if (this.armed && lift > G.jumpLift && rise > G.jumpRise && s.t - this.lastJump > G.jumpCooldownMs) {
      jump = true;
      this.armed = false;
      this.lastJump = s.t;
    }

    // --- Cúi: cần 2 khung liên tiếp để tránh nhiễu ---
    if (!this.crouch) {
      this.crouchFrames = drop > G.crouchOn ? this.crouchFrames + 1 : 0;
      if (this.crouchFrames >= 2) {
        this.crouch = true;
        this.crouchSince = s.t;
      }
    } else if (drop < G.crouchOff) {
      this.crouch = false;
      this.crouchFrames = 0;
    }

    // --- Làn: ngưỡng vào lớn hơn ngưỡng ra để không nhấp nháy ---
    if (offset > G.laneOn) this.lane = 2;
    else if (offset < -G.laneOn) this.lane = 0;
    else if (Math.abs(offset) < G.laneOff) this.lane = 1;
    else if (this.lane === 2 && offset < 0) this.lane = 1;
    else if (this.lane === 0 && offset > 0) this.lane = 1;

    // --- Mốc trôi dần theo bé khi đứng bình thường ---
    const dt = this.lastT ? Math.min(200, s.t - this.lastT) : 0;
    this.lastT = s.t;
    const stuck =
      (this.airSince > 0 && s.t - this.airSince > G.stuckAirMs) ||
      (this.crouch && s.t - this.crouchSince > G.stuckCrouchMs);
    if (stuck) {
      b.shoulderY = s.shoulderY;
      b.hipY = s.hipY;
      b.torso = Math.max(b.torso * 0.6, Math.min(b.torso * 1.6, s.torso));
      this.crouch = false;
      this.crouchFrames = 0;
      this.armed = true;
      this.airSince = 0;
      this.history = [];
    } else if (!this.crouch && Math.abs(shoulderRise) < 0.15 && Math.abs(hipRise) < 0.15) {
      const k = dt / G.driftMs;
      b.shoulderY += (s.shoulderY - b.shoulderY) * k;
      b.hipY += (s.hipY - b.hipY) * k;
      b.torso += (s.torso - b.torso) * k;
    }

    return { lane: this.lane, jump, crouch: this.crouch, lift, drop, offset };
  }
}

/**
 * Gán các khung xương cho người chơi theo vị trí gần nhất.
 * Trả về chỉ số khung xương của từng bé, hoặc -1.
 */
export function assignPoses(xs: number[], refs: number[]): number[] {
  if (refs.length === 1) {
    let best = -1;
    xs.forEach((x, i) => {
      if (best < 0 || Math.abs(x - refs[0]) < Math.abs(xs[best] - refs[0])) best = i;
    });
    return [best];
  }
  if (xs.length === 0) return refs.map(() => -1);
  if (xs.length === 1) {
    const first = Math.abs(xs[0] - refs[0]) <= Math.abs(xs[0] - refs[1]);
    return first ? [0, -1] : [-1, 0];
  }
  let best: [number, number] = [0, 1];
  let cost = Infinity;
  for (let i = 0; i < xs.length; i++)
    for (let j = 0; j < xs.length; j++) {
      if (i === j) continue;
      const c = Math.abs(xs[i] - refs[0]) + Math.abs(xs[j] - refs[1]);
      // Bằng điểm thì giữ thứ tự trái - phải
      if (c < cost - 1e-9 || (Math.abs(c - cost) < 1e-9 && xs[i] < xs[j])) {
        cost = c;
        best = [i, j];
      }
    }
  return best;
}
