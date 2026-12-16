import {
  ANSWER_COINS, ANSWER_SCORE, COIN_SCORE, JUMP_HEIGHT, LANE_WIDTH, STAGES, laneX, speedAt, stageLength,
  type Lane, type Level,
} from '../config';
import { questionSource, type Subject } from '../learning/questions';
import { makeRng } from '../rng';
import { ACTION_OF, Course, type Gate, type ObstacleKind } from './spawner';

export interface Command { lane: Lane; jump: boolean; crouch: boolean }
export const IDLE: Command = { lane: 1, jump: false, crouch: false };

export type Hint = 'jump' | 'crouch' | 'left' | 'right';

export interface Player {
  index: number;
  dist: number;
  lane: Lane;
  x: number;
  y: number;
  airTime: number; // thời gian đã ở trên không, -1 = trên mặt đất
  crouching: boolean;
  crouchHold: number;
  jumpBuffer: number;
  hearts: number;
  coins: number;
  coinsSeen: number;
  coinsTaken: number;
  bonus: number;
  hits: number;
  correct: number;
  answered: number;
  invulnerable: number;
  slow: number;
  status: 'running' | 'finished' | 'out';
  finishOrder: number;
}

export type GameEvent =
  | { type: 'jump' | 'coin' | 'finish' | 'out'; player: number; id?: number }
  | { type: 'hit'; player: number; kind: ObstacleKind; lostCoins: number }
  | { type: 'answer'; player: number; gate: Gate; right: boolean; chosen: Lane }
  | { type: 'question'; gate: Gate };

export interface RunOptions {
  level: Level;
  players: 1 | 2;
  /** Chỉ số màn, hoặc null cho chế độ vô tận */
  stage: number | null;
  seed: number;
  subjects: Subject[];
}

export const VIEW_AHEAD = 110;

export class Simulation {
  readonly players: Player[];
  readonly course: Course;
  time = 0;
  over = false;
  /** Câu hỏi đang hiện trên màn hình */
  activeGate: Gate | null = null;
  private events: GameEvent[] = [];
  private lastFinish = { time: -1, order: 0 };

  constructor(readonly options: RunOptions) {
    const { level, stage, seed, subjects } = options;
    const length = stage === null ? null : stageLength(level, STAGES[stage].seconds);
    this.course = new Course(level, makeRng(seed), length, questionSource(makeRng(seed ^ 0x9e3779b9), level.id, subjects));
    this.players = Array.from({ length: options.players }, (_, index) => ({
      index, dist: 0, lane: 1, x: 0, y: 0, airTime: -1, crouching: false, crouchHold: 0, jumpBuffer: 0,
      hearts: level.hearts, coins: 0, coinsSeen: 0, coinsTaken: 0, bonus: 0, hits: 0, correct: 0, answered: 0,
      invulnerable: 0, slow: 0, status: 'running', finishOrder: 0,
    }));
    this.course.extend(VIEW_AHEAD);
  }

  get lead() {
    return Math.max(...this.players.map((p) => p.dist));
  }

  /** Vị trí camera: theo các bé còn chạy */
  get focus() {
    const running = this.players.filter((p) => p.status === 'running');
    const list = running.length ? running : this.players.filter((p) => p.status === 'finished');
    if (!list.length) return this.lead;
    return list.reduce((s, p) => s + p.dist, 0) / list.length;
  }

  /** 0..1 theo quãng đường, hoặc theo thời gian ở level Dễ vô tận; null nếu không có đích */
  get progress(): number | null {
    const { length } = this.course;
    if (length) return Math.min(1, this.lead / length);
    const limit = this.options.level.endlessLimit;
    return limit ? Math.min(1, this.time / limit) : null;
  }

  score(p: Player) {
    return Math.floor(p.dist) + p.coinsTaken * COIN_SCORE + p.bonus;
  }

  /** Tối đa 3 sao: về đích, ăn nửa số tiền, va chạm không quá 2 lần */
  stars(p: Player) {
    if (p.status !== 'finished' || this.options.stage === null) return 0;
    return 1 + (p.coinsTaken >= p.coinsSeen * 0.5 ? 1 : 0) + (p.hits <= 2 ? 1 : 0);
  }

  drainEvents(): GameEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  step(dt: number, commands: Command[]) {
    if (this.over) return;
    this.time += dt;
    this.course.extend(this.lead + VIEW_AHEAD);
    for (const p of this.players) if (p.status === 'running') this.stepPlayer(p, dt, commands[p.index] ?? IDLE);

    this.updateQuestion();
    const limit = this.options.stage === null ? this.options.level.endlessLimit : null;
    if (limit && this.time >= limit) for (const p of this.players) if (p.status === 'running') this.finish(p);
    if (this.players.every((p) => p.status !== 'running')) this.over = true;
    this.course.prune(Math.min(...this.players.filter((p) => p.status === 'running').map((p) => p.dist), this.lead) - 25);
  }

  private stepPlayer(p: Player, dt: number, cmd: Command) {
    const { level } = this.options;
    let v = speedAt(level, p.dist);
    if (p.slow > 0) v *= 0.5;
    else if (this.lead - p.dist > 0.5) v *= 1.12; // bé chạy sau được đuổi theo
    const prev = p.dist;
    p.dist += v * dt;
    p.slow = Math.max(0, p.slow - dt);
    p.invulnerable = Math.max(0, p.invulnerable - dt);

    // Đổi làn
    p.lane = cmd.lane;
    const target = laneX(p.lane);
    const move = 12 * dt;
    p.x = Math.abs(target - p.x) <= move ? target : p.x + Math.sign(target - p.x) * move;

    // Nhảy, có nhớ lệnh một chút nếu bé nhảy khi nhân vật chưa chạm đất
    if (cmd.jump) p.jumpBuffer = 0.25;
    if (p.jumpBuffer > 0 && p.airTime < 0) {
      p.airTime = 0;
      p.jumpBuffer = 0;
      this.events.push({ type: 'jump', player: p.index });
    }
    p.jumpBuffer = Math.max(0, p.jumpBuffer - dt);
    if (p.airTime >= 0) {
      p.airTime += dt;
      const k = p.airTime / level.airTime;
      p.y = k >= 1 ? 0 : JUMP_HEIGHT * 4 * k * (1 - k);
      if (k >= 1) p.airTime = -1;
    }

    // Cúi giữ tối thiểu 0,6 giây để bù trễ
    p.crouchHold = cmd.crouch ? 0.6 : Math.max(0, p.crouchHold - dt);
    p.crouching = p.crouchHold > 0 && p.airTime < 0;

    this.collect(p, prev);
    this.collide(p, prev);
    this.passGate(p, prev);

    const { length } = this.course;
    if (p.status === 'running' && length && p.dist >= length) this.finish(p);
  }

  private crossed = (prev: number, now: number, pos: number) => prev < pos && now >= pos;

  private collect(p: Player, prev: number) {
    for (const c of this.course.coins) {
      if (c.pos > p.dist) break;
      if (!this.crossed(prev, p.dist, c.pos)) continue;
      p.coinsSeen++;
      if (Math.abs(p.x - laneX(c.lane)) > LANE_WIDTH * 0.55) continue;
      if (c.high && p.y < 0.6) continue;
      p.coins++;
      p.coinsTaken++;
      this.events.push({ type: 'coin', player: p.index, id: c.id });
    }
  }

  private collide(p: Player, prev: number) {
    for (const row of this.course.rows) {
      if (row.pos > p.dist) break;
      if (!this.crossed(prev, p.dist, row.pos) || p.invulnerable > 0) continue;
      // Chỉ xét làn gần nhất: bé đang bước dở được tính là đã sang
      const lane = Math.round(p.x / LANE_WIDTH + 1);
      const kind = row.lanes[lane];
      if (!kind) continue;
      const action = ACTION_OF[kind];
      const safe = action === 'jump' ? p.y > 0.35 : action === 'crouch' ? p.crouching : false;
      if (!safe) this.hit(p, kind);
    }
  }

  private hit(p: Player, kind: ObstacleKind) {
    p.hits++;
    p.invulnerable = 1.6;
    p.slow = 0.6;
    let lostCoins = 0;
    if (p.hearts === Infinity) {
      lostCoins = Math.min(3, p.coins);
      p.coins -= lostCoins;
    } else p.hearts--;
    this.events.push({ type: 'hit', player: p.index, kind, lostCoins });
    if (p.hearts <= 0) {
      p.status = 'out';
      p.y = 0;
      this.events.push({ type: 'out', player: p.index });
    }
  }

  private passGate(p: Player, prev: number) {
    if (p.status !== 'running') return;
    for (const gate of this.course.gates) {
      if (!this.crossed(prev, p.dist, gate.pos)) continue;
      const chosen = Math.round(p.x / LANE_WIDTH + 1) as Lane;
      const right = chosen === gate.question.correct;
      p.answered++;
      if (right) {
        p.correct++;
        p.coins += ANSWER_COINS;
        p.bonus += ANSWER_SCORE;
      }
      this.events.push({ type: 'answer', player: p.index, gate, right, chosen });
    }
  }

  private finish(p: Player) {
    p.status = 'finished';
    p.y = 0;
    p.airTime = -1;
    p.crouching = false;
    // Về đích cùng lúc thì cùng thứ hạng
    if (this.time !== this.lastFinish.time) this.lastFinish = { time: this.time, order: this.lastFinish.order + 1 };
    p.finishOrder = this.lastFinish.order;
    this.events.push({ type: 'finish', player: p.index });
  }

  private updateQuestion() {
    const running = this.players.filter((p) => p.status === 'running');
    const gate = this.course.gates.find((g) =>
      running.some((p) => p.dist < g.pos && g.pos - p.dist < speedAt(this.options.level, p.dist) * (this.options.level.readTime - 0.2)),
    ) ?? null;
    if (gate && gate !== this.activeGate) this.events.push({ type: 'question', gate });
    this.activeGate = gate;
  }

  /** Động tác bé cần làm ngay bây giờ */
  hintFor(p: Player): Hint | null {
    if (p.status !== 'running') return null;
    const v = speedAt(this.options.level, p.dist);
    const row = this.course.rows.find((r) => r.pos > p.dist);
    if (!row) return null;
    const kind = row.lanes[p.lane];
    if (!kind) return null;
    const time = (row.pos - p.dist) / v;
    const action = ACTION_OF[kind];
    if (time > this.options.level.hintTime + (action === 'dodge' ? 0.9 : 0)) return null;
    if (action !== 'dodge') return action;
    const free = row.lanes.map((k, i) => (k === 'big' ? -1 : i)).filter((i) => i >= 0);
    const to = free.sort((a, b) => Math.abs(a - p.lane) - Math.abs(b - p.lane))[0];
    return to < p.lane ? 'left' : 'right';
  }
}
