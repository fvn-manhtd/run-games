import type { NormalizedLandmark, PoseLandmarker } from '@mediapipe/tasks-vision';
import type { Command } from '../game/simulation';
import { assignPoses, Calibrator, GestureDetector, type GestureState, type PoseSample } from './gestures';

const [NOSE, SHOULDER_L, SHOULDER_R, WRIST_L, WRIST_R, HIP_L, HIP_R] = [0, 11, 12, 15, 16, 23, 24];
const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28]];
export const PLAYER_COLORS = ['#2f9bff', '#ff4f93'];

export type Advice = 'ok' | 'missing' | 'closer' | 'farther';

export interface Tracked {
  sample: PoseSample | null;
  landmarks: NormalizedLandmark[] | null;
  lastSeen: number;
  x: number;
  calibrator: Calibrator;
  detector: GestureDetector | null;
  torso: number;
  state: GestureState | null;
  jumpPending: boolean;
  jumpCount: number;
  handsUpSince: number;
  advice: Advice;
  face: string | null;
}

export function toSample(lm: NormalizedLandmark[], aspect: number, t: number): PoseSample | null {
  const seen = (i: number) => (lm[i].visibility ?? 1) > 0.4;
  if (!seen(SHOULDER_L) || !seen(SHOULDER_R) || !(seen(HIP_L) || seen(HIP_R))) return null;
  const shoulderY = (lm[SHOULDER_L].y + lm[SHOULDER_R].y) / 2;
  const hipY = (lm[HIP_L].y + lm[HIP_R].y) / 2;
  const torso = hipY - shoulderY;
  if (torso < 0.04) return null;
  const x = (lm[SHOULDER_L].x + lm[SHOULDER_R].x + lm[HIP_L].x + lm[HIP_R].x) / 4;
  return {
    t, x: (1 - x) * aspect, shoulderY, hipY, torso,
    handsUp: lm[WRIST_L].y < lm[NOSE].y && lm[WRIST_R].y < lm[NOSE].y,
  };
}

let landmarkerPromise: Promise<PoseLandmarker> | null = null;

async function loadLandmarker(): Promise<PoseLandmarker> {
  const { FilesetResolver, PoseLandmarker } = await import('@mediapipe/tasks-vision');
  const base = import.meta.env.BASE_URL;
  const files = await FilesetResolver.forVisionTasks(`${base}wasm`);
  const create = (delegate: 'GPU' | 'CPU') =>
    PoseLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: `${base}models/pose_landmarker_lite.task`, delegate },
      runningMode: 'VIDEO',
      numPoses: 1,
    });
  try {
    return await create('GPU');
  } catch (e) {
    console.warn('Không dùng được GPU, chuyển sang CPU', e);
    return create('CPU');
  }
}

/** Chạy nhận diện trên từng khung hình camera và giữ trạng thái của từng bé */
export class PoseTracker {
  players: Tracked[] = [];
  /** Số lần nhận diện mỗi giây và thời gian mỗi lần (ms), để đo hiệu năng */
  rate = 0;
  cost = 0;
  private landmarker: PoseLandmarker | null = null;
  private running = false;
  private lastTime = -1;
  private lastStamp = 0;
  private overlay: HTMLCanvasElement | null = null;

  constructor(readonly video: HTMLVideoElement, private count: 1 | 2) {
    this.resetCalibration();
  }

  async load() {
    landmarkerPromise ??= loadLandmarker();
    try {
      this.landmarker = await landmarkerPromise;
    } catch (e) {
      landmarkerPromise = null; // cho phép thử lại
      throw e;
    }
    await this.landmarker.setOptions({ numPoses: this.count });
  }

  setOverlay(canvas: HTMLCanvasElement | null) {
    this.overlay = canvas;
  }

  get aspect() {
    return this.video.videoWidth / this.video.videoHeight || 4 / 3;
  }

  resetCalibration() {
    this.players = Array.from({ length: this.count }, (_, i) => ({
      sample: null, landmarks: null, lastSeen: 0,
      x: this.home(i),
      calibrator: new Calibrator(), detector: null, torso: 0, state: null, jumpPending: false, jumpCount: 0,
      handsUpSince: 0, advice: 'missing' as Advice, face: null,
    }));
  }

  private home(i: number) {
    return this.aspect * (this.count === 1 ? 0.5 : i === 0 ? 0.25 : 0.75);
  }

  get calibrated() {
    return this.players.every((p) => p.detector);
  }

  start() {
    if (this.running) return;
    this.running = true;
    const loop = () => {
      if (!this.running) return;
      this.tick();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  stop() {
    this.running = false;
  }

  private tick() {
    const { video, landmarker } = this;
    if (!landmarker || video.readyState < 2 || video.currentTime === this.lastTime) return;
    this.lastTime = video.currentTime;
    // MediaPipe yêu cầu mốc thời gian luôn tăng
    const now = Math.max(performance.now(), this.lastStamp + 1);
    const result = landmarker.detectForVideo(video, now);
    const cost = performance.now() - now;
    this.cost += (cost - this.cost) * 0.1;
    if (this.lastStamp) this.rate += (1000 / (now - this.lastStamp) - this.rate) * 0.1;
    this.lastStamp = now;
    this.handle(result.landmarks, now);
  }

  /** Tách riêng để test được mà không cần camera */
  handle(poses: NormalizedLandmark[][], now: number) {
    const found = poses
      .map((lm) => ({ lm, s: toSample(lm, this.aspect, now) }))
      .filter((p): p is { lm: NormalizedLandmark[]; s: PoseSample } => p.s !== null);
    const refs = this.players.map((p, i) => (p.detector ? p.x : this.home(i)));
    const picks = assignPoses(found.map((f) => f.s.x), refs);

    this.players.forEach((p, i) => {
      const f = found[picks[i]];
      // Cỡ người khác hẳn lúc căn chỉnh: có người khác đi ngang qua
      const wrongSize = f && p.detector && (f.s.torso < p.torso * 0.4 || f.s.torso > p.torso * 2.2);
      if (!f || wrongSize) {
        p.sample = p.landmarks = null;
        p.advice = 'missing';
        p.handsUpSince = 0;
        if (!p.detector) p.calibrator.reset();
        return;
      }
      p.sample = f.s;
      p.landmarks = f.lm;
      p.lastSeen = now;
      p.handsUpSince = f.s.handsUp ? p.handsUpSince || now : 0;
      if (p.detector) {
        p.x = f.s.x;
        p.state = p.detector.update(f.s);
        if (p.state.jump) {
          p.jumpPending = true;
          p.jumpCount++;
        }
        return;
      }
      // Cần chừa khoảng trống trên đầu để nhảy không ra khỏi khung hình
      p.advice = f.s.torso > 0.36 || f.lm[NOSE].y < 0.08 ? 'farther' : f.s.torso < 0.09 ? 'closer' : 'ok';
      if (p.advice !== 'ok') return p.calibrator.reset();
      const base = p.calibrator.add(f.s);
      if (base) {
        p.detector = new GestureDetector(base);
        p.torso = base.torso;
        p.x = base.x;
        p.face = this.snapFace(f.lm);
      }
    });
    this.draw();
  }

  /** Lấy lệnh cho game; cú nhảy chỉ trả về một lần */
  command(i: number): Command {
    const p = this.players[i];
    const jump = p.jumpPending;
    p.jumpPending = false;
    return { lane: p.state?.lane ?? 1, jump, crouch: p.sample ? p.state?.crouch ?? false : false };
  }

  /** Ảnh mặt nhỏ cho HUD. Chỉ nằm trong bộ nhớ, không lưu, không gửi đi. */
  private snapFace(lm: NormalizedLandmark[]): string | null {
    const { videoWidth: w, videoHeight: h } = this.video;
    if (!w) return null;
    const size = Math.max(40, Math.abs(lm[SHOULDER_L].x - lm[SHOULDER_R].x) * w * 1.1);
    const c = document.createElement('canvas');
    c.width = c.height = 96;
    const g = c.getContext('2d')!;
    g.translate(96, 0);
    g.scale(-1, 1);
    g.drawImage(this.video, lm[NOSE].x * w - size / 2, lm[NOSE].y * h - size * 0.55, size, size, 0, 0, 96, 96);
    return c.toDataURL('image/jpeg', 0.8);
  }

  private draw() {
    const c = this.overlay;
    if (!c) return;
    const w = (c.width = this.video.videoWidth || 640);
    const h = (c.height = this.video.videoHeight || 480);
    const g = c.getContext('2d')!;
    g.lineWidth = 8;
    g.lineCap = 'round';
    if (this.count === 2) {
      g.strokeStyle = '#ffffffaa';
      g.setLineDash([14, 14]);
      g.beginPath();
      g.moveTo(w / 2, 0);
      g.lineTo(w / 2, h);
      g.stroke();
      g.setLineDash([]);
    }
    this.players.forEach((p, i) => {
      if (!p.landmarks) return;
      g.strokeStyle = PLAYER_COLORS[i];
      g.beginPath();
      for (const [a, b] of BONES) {
        const [A, B] = [p.landmarks[a], p.landmarks[b]];
        if ((A.visibility ?? 1) < 0.4 || (B.visibility ?? 1) < 0.4) continue;
        g.moveTo((1 - A.x) * w, A.y * h);
        g.lineTo((1 - B.x) * w, B.y * h);
      }
      g.stroke();
    });
  }
}
