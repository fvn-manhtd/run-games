import { speedAt, type Lane } from '../config';
import type { Command, Player, Simulation } from './simulation';

/** Người chơi tự động: chạy nền ở menu và dùng trong test */
export function autopilot() {
  const lanes: Record<number, Lane> = {};
  return (sim: Simulation, p: Player): Command => {
    let lane = lanes[p.index] ?? 1;
    const hint = sim.hintFor(p);
    if (hint === 'left') lane = (lane - 1) as Lane;
    if (hint === 'right') lane = (lane + 1) as Lane;
    if (sim.activeGate) lane = sim.activeGate.question.correct;
    lanes[p.index] = lane;
    const row = sim.course.rows.find((r) => r.pos > p.dist);
    const time = row ? (row.pos - p.dist) / speedAt(sim.options.level, p.dist) : 9;
    return { lane, jump: hint === 'jump' && time < 0.5 && p.airTime < 0, crouch: hint === 'crouch' && time < 0.5 };
  };
}
