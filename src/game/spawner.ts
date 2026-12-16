import { GATE_EVERY, speedAt, type Lane, type Level } from '../config';
import type { Question } from '../learning/questions';
import { pick, randInt, shuffle, type Rng } from '../rng';

/** baby = khủng long con, log = khúc gỗ: nhảy. ptero = thằn lằn bay: cúi. big = khủng long lớn: đổi làn. */
export type ObstacleKind = 'baby' | 'log' | 'ptero' | 'big';
export type Action = 'jump' | 'crouch' | 'dodge';

export const ACTION_OF: Record<ObstacleKind, Action> = { baby: 'jump', log: 'jump', ptero: 'crouch', big: 'dodge' };

export interface Row { id: number; pos: number; lanes: (ObstacleKind | null)[] }
export interface Coin { id: number; pos: number; lane: Lane; high: boolean }
export interface Gate { id: number; pos: number; question: Question }

const LANES: Lane[] = [0, 1, 2];

/** Sinh đường chạy dần theo quãng đường. Hai bé dùng chung một Course. */
export class Course {
  rows: Row[] = [];
  coins: Coin[] = [];
  gates: Gate[] = [];
  private cursor: number;
  private lastGate = 0;
  private done = false;
  private nextId = 1;

  constructor(
    private level: Level,
    private rng: Rng,
    /** null = vô tận */
    readonly length: number | null,
    private nextQuestion: (() => Question) | null,
  ) {
    this.cursor = level.speedStart * 2;
  }

  extend(to: number) {
    while (!this.done && this.cursor < to) this.step();
  }

  private step() {
    const { level, rng } = this;
    const v = speedAt(level, this.cursor);
    const end = this.length ?? Infinity;

    if (this.nextQuestion && this.cursor - this.lastGate >= GATE_EVERY * v - level.readTime * v) {
      const pos = this.cursor + level.readTime * v;
      if (pos < end - 3 * v) {
        this.gates.push({ id: this.nextId++, pos, question: this.nextQuestion() });
        this.lastGate = pos;
        this.cursor = pos + 0.8 * v;
        return;
      }
    }

    const lanes = this.makeRow();
    // Phải đổi làn thì cho thêm thời gian để bé bước
    const dodge = lanes.includes('big') ? 0.5 : 0;
    const gap = (level.gapMin + rng() * level.gapExtra + dodge) * v;
    const pos = this.cursor + gap;
    if (pos > end - 1.5 * v) {
      this.done = true;
      return;
    }
    this.rows.push({ id: this.nextId++, pos, lanes });
    this.addCoins(pos, gap, lanes, v);
    this.cursor = pos;
  }

  private makeRow(): (ObstacleKind | null)[] {
    const { level, rng } = this;
    const kinds = ['baby', 'log', 'big', ...(level.duck ? ['ptero'] : []), ...(level.combos ? ['combo'] : [])];
    const kind = pick(rng, kinds);
    const order = shuffle(rng, LANES);
    const lanes: (ObstacleKind | null)[] = [null, null, null];
    if (kind === 'log') return ['log', 'log', 'log'];
    if (kind === 'ptero') {
      // Chắn cả ba làn để bé thật sự phải cúi
      return ['ptero', 'ptero', 'ptero'];
    }
    if (kind === 'combo') {
      lanes[order[0]] = lanes[order[1]] = 'big';
      lanes[order[2]] = rng() < 0.5 ? 'baby' : 'ptero';
      return lanes;
    }
    const count = level.id === 'easy' ? 1 : randInt(rng, 1, 2);
    for (let i = 0; i < count; i++) lanes[order[i]] = kind as ObstacleKind;
    return lanes;
  }

  private addCoins(pos: number, gap: number, lanes: (ObstacleKind | null)[], v: number) {
    const { rng } = this;
    const open = LANES.filter((l) => lanes[l] !== 'big');
    const lane = pick(rng, open);
    // Hàng tiền dẫn bé vào làn đi được
    const n = randInt(rng, 3, 6);
    const start = pos - gap * 0.5;
    for (let i = 0; i < n; i++) {
      const p = start + i * 1.8;
      if (p < pos - 0.45 * v) this.coins.push({ id: this.nextId++, pos: p, lane, high: false });
    }
    const kind = lanes[lane];
    if (kind && ACTION_OF[kind] === 'jump') {
      for (const d of [-1.2, 0, 1.2]) this.coins.push({ id: this.nextId++, pos: pos + d, lane, high: true });
    }
  }

  /** Bỏ những gì đã ở sau lưng để chạy vô tận không phình bộ nhớ */
  prune(before: number) {
    const keep = <T extends { pos: number }>(list: T[]) => (list.length && list[0].pos < before ? list.filter((i) => i.pos >= before) : list);
    this.rows = keep(this.rows);
    this.coins = keep(this.coins);
    this.gates = keep(this.gates);
  }
}
