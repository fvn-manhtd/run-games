import { describe, expect, it } from 'vitest';
import { assignPoses, Calibrator, GestureDetector, type PoseSample } from '../src/input/gestures';

const T = 0.2; // chiều dài thân
const base = { x: 0.66, shoulderY: 0.4, hipY: 0.6, torso: T };
const FRAME = 1000 / 30;

/** Giả lập bé: dx và up tính theo chiều dài thân; down là độ hạ vai */
function run(fn: (t: number) => { dx?: number; up?: number; down?: number; scale?: number }, ms: number, noise = 0) {
  const g = new GestureDetector(base);
  let seed = 1;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 2 * noise * T;
  const out = [];
  for (let t = 1000; t < 1000 + ms; t += FRAME) {
    const { dx = 0, up = 0, down = 0 } = fn(t - 1000);
    const s: PoseSample = {
      t, x: base.x + dx * T + rnd(), shoulderY: base.shoulderY + (down - up) * T + rnd(),
      hipY: base.hipY + (down * 0.8 - up) * T + rnd(), torso: T, handsUp: false,
    };
    out.push(g.update(s));
  }
  return out;
}
/** Cú nhảy thật dài 450 ms, lấy đà bằng cách nhún xuống */
const hop = (t: number, at: number, h: number) => {
  const k = (t - at) / 450;
  if (k > 0 && k < 1) return { up: h * 4 * k * (1 - k) };
  if (t > at - 200 && t <= at) return { down: 0.15 };
  return {};
};
const jumps = (o: { jump: boolean }[]) => o.filter((s) => s.jump).length;

describe('nhận diện động tác', () => {
  it('một cú nhảy chỉ tính một lần', () => {
    expect(jumps(run((t) => hop(t, 500, 0.5), 2000, 0.01))).toBe(1);
  });
  it('nhận cú nhảy thấp của bé nhỏ', () => {
    expect(jumps(run((t) => hop(t, 500, 0.27), 2000, 0.01))).toBe(1);
  });
  it('nhận ba cú nhảy liên tiếp', () => {
    const o = run((t) => [500, 1300, 2100].map((a) => hop(t, a, 0.5)).find((h) => 'up' in h) ?? {}, 3500);
    expect(jumps(o)).toBe(3);
  });
  it('đứng lắc lư và nhún nhẹ thì không nhận nhầm', () => {
    const o = run((t) => ({ dx: 0.25 * Math.sin(t / 300), up: 0.07 * Math.sin(t / 200) }), 8000, 0.015);
    expect(jumps(o)).toBe(0);
    expect(o.some((s) => s.crouch)).toBe(false);
    expect(o.every((s) => s.lane === 1)).toBe(true);
  });
  it('bước dần lại gần camera không bị tính là nhảy', () => {
    expect(jumps(run((t) => ({ up: Math.min(0.6, t / 5000) }), 5000, 0.005))).toBe(0);
  });
  it('cúi giữ được tới khi đứng lên, và đứng lên không thành nhảy', () => {
    const o = run((t) => ({ down: t > 500 && t < 1500 ? 0.6 : 0 }), 2500);
    expect(o[30].crouch).toBe(true);
    expect(o.at(-1)!.crouch).toBe(false);
    expect(jumps(o)).toBe(0);
  });
  it('bước trái, phải rồi về giữa', () => {
    const o = run((t) => ({ dx: t < 500 ? 0 : t < 1000 ? -0.9 : t < 1500 ? 0.9 : 0.1 }), 2000);
    expect([o[5], o[25], o[40], o.at(-1)!].map((s) => s.lane)).toEqual([1, 0, 2, 1]);
  });
  it('đứng ở ranh giới không nhấp nháy giữa hai làn', () => {
    const o = run((t) => ({ dx: 0.5 + 0.12 * Math.sin(t / 60) }), 3000);
    const changes = o.filter((s, i) => i > 0 && s.lane !== o[i - 1].lane).length;
    expect(changes).toBeLessThanOrEqual(1);
  });
});

describe('căn chỉnh', () => {
  const s = (t: number, x = 0.5): PoseSample => ({ t, x, shoulderY: 0.4, hipY: 0.6, torso: 0.2, handsUp: false });
  it('đứng yên đủ lâu thì có mốc', () => {
    const c = new Calibrator(2000);
    let r = null;
    for (let t = 0; t <= 2100 && !r; t += 50) r = c.add(s(t));
    expect(r).toMatchObject({ x: 0.5, torso: 0.2 });
  });
  it('còn di chuyển thì chờ lại từ đầu', () => {
    const c = new Calibrator(2000);
    for (let t = 0; t <= 5000; t += 50) expect(c.add(s(t, 0.3 + t / 10000))).toBeNull();
  });
});

describe('gán hai bé', () => {
  it('không phụ thuộc thứ tự camera trả về', () => {
    expect(assignPoses([0.9, 0.3], [0.35, 0.95])).toEqual([1, 0]);
    expect(assignPoses([0.3, 0.9], [0.35, 0.95])).toEqual([0, 1]);
  });
  it('mất một bé thì bé còn lại vẫn đúng', () => {
    expect(assignPoses([0.92], [0.35, 0.95])).toEqual([-1, 0]);
    expect(assignPoses([], [0.35, 0.95])).toEqual([-1, -1]);
  });
  it('một bé: chọn người gần nhất, bỏ qua người đứng xa', () => {
    expect(assignPoses([0.1, 0.6], [0.65])).toEqual([1]);
    expect(assignPoses([], [0.65])).toEqual([-1]);
  });
});
