import { describe, expect, it } from 'vitest';
import { LEVELS, speedAt, type LevelId } from '../src/config';
import { autopilot } from '../src/game/autopilot';
import { Simulation, type Command, type GameEvent, type Player, type RunOptions } from '../src/game/simulation';
import { ACTION_OF, Course } from '../src/game/spawner';
import { makeRng } from '../src/rng';

const ids = Object.keys(LEVELS) as LevelId[];
const opts = (o: Partial<RunOptions>): RunOptions => ({
  level: LEVELS.medium, players: 1, stage: 0, seed: 7, subjects: ['math'], ...o,
});

const still = (): Command => ({ lane: 1, jump: false, crouch: false });

function play(sim: Simulation, ai: (s: Simulation, p: Player) => Command, maxSeconds = 600) {
  const events: GameEvent[] = [];
  while (!sim.over && sim.time < maxSeconds) {
    sim.step(1 / 60, sim.players.map((p) => ai(sim, p)));
    events.push(...sim.drainEvents());
  }
  return events;
}

describe('đường chạy', () => {
  for (const id of ids)
    it(`${id}: luôn vượt qua được và đủ thời gian`, () => {
      const level = LEVELS[id];
      for (let seed = 0; seed < 200; seed++) {
        const c = new Course(level, makeRng(seed), null, null);
        c.extend(3000);
        c.rows.forEach((r, i) => {
          expect(r.lanes.some((k) => k !== 'big')).toBe(true);
          if (!level.duck) expect(r.lanes).not.toContain('ptero');
          if (i) {
            const dt = (r.pos - c.rows[i - 1].pos) / speedAt(level, r.pos);
            expect(dt).toBeGreaterThan(level.gapMin * 0.95);
            expect(dt).toBeGreaterThan(level.airTime);
          }
        });
      }
    });
  it('không có chướng ngại vật trong lúc đọc câu hỏi', () => {
    for (const id of ids) {
      const sim = new Simulation(opts({ level: LEVELS[id], stage: null }));
      sim.course.extend(3000);
      expect(sim.course.gates.length).toBeGreaterThan(3);
      for (const g of sim.course.gates) {
        const clear = LEVELS[id].readTime * speedAt(LEVELS[id], g.pos) * 0.9;
        expect(sim.course.rows.some((r) => r.pos > g.pos - clear && r.pos < g.pos + 3)).toBe(false);
      }
    }
  });
});

describe('lượt chơi', () => {
  for (const id of ids)
    it(`${id}: làm đúng gợi ý thì về đích, không va chạm`, () => {
      for (let stage = 0; stage < 5; stage++)
        for (let seed = 0; seed < 20; seed++) {
          const sim = new Simulation(opts({ level: LEVELS[id], stage, seed }));
          play(sim, autopilot());
          const p = sim.players[0];
          expect(p.hits).toBe(0);
          expect(p.status).toBe('finished');
          expect(p.correct).toBe(p.answered);
          expect(p.answered).toBeGreaterThan(0);
          expect(sim.time).toBeGreaterThan(50);
          expect(sim.time).toBeLessThan(110);
        }
    });
  it('đứng im: Dễ vẫn về đích, Khó thì hết tim', () => {
    const easy = new Simulation(opts({ level: LEVELS.easy }));
    play(easy, still);
    expect(easy.players[0].status).toBe('finished');
    expect(easy.players[0].hits).toBeGreaterThan(0);
    expect(easy.players[0].coins).toBeGreaterThanOrEqual(0);
    const hard = new Simulation(opts({ level: LEVELS.hard, stage: null }));
    play(hard, still);
    expect(hard.players[0]).toMatchObject({ status: 'out', hearts: 0, hits: 3 });
  });
  it('trả lời sai không mất tim', () => {
    const sim = new Simulation(opts({ level: LEVELS.hard }));
    const ai = autopilot();
    play(sim, (s, p) => {
      const c = ai(s, p);
      return s.activeGate ? { ...c, lane: ((s.activeGate.question.correct + 1) % 3) as 0 | 1 | 2 } : c;
    });
    expect(sim.players[0].answered).toBeGreaterThan(0);
    expect(sim.players[0].correct).toBe(0);
    expect(sim.players[0].hearts).toBe(3);
  });
  it('vô tận ở level Dễ dừng sau 3 phút', () => {
    const sim = new Simulation(opts({ level: LEVELS.easy, stage: null }));
    play(sim, still);
    expect(sim.time).toBeCloseTo(180, 0);
  });
  it('hai bé: một bé hết tim, bé kia vẫn chạy tới đích', () => {
    const sim = new Simulation(opts({ level: LEVELS.hard, players: 2 }));
    const ai = autopilot();
    const events = play(sim, (s, p) => (p.index === 0 ? still() : ai(s, p)));
    expect(sim.players.map((p) => p.status)).toEqual(['out', 'finished']);
    expect(events.filter((e) => e.type === 'out')).toHaveLength(1);
    expect(sim.stars(sim.players[0])).toBe(0);
    expect(sim.stars(sim.players[1])).toBeGreaterThanOrEqual(2);
  });
  it('mỗi động tác chỉ né đúng loại của nó', () => {
    expect(ACTION_OF).toEqual({ baby: 'jump', log: 'jump', ptero: 'crouch', big: 'dodge' });
  });
});
