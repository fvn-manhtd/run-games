import type { Lane } from '../config';
import type { Command } from '../game/simulation';

// Chỉ dùng khi ?debug=1. Bé 1: A D W S. Bé 2 (hoặc khi chơi một mình): các phím mũi tên.
const KEYS = [
  { left: 'KeyA', right: 'KeyD', jump: 'KeyW', crouch: 'KeyS' },
  { left: 'ArrowLeft', right: 'ArrowRight', jump: 'ArrowUp', crouch: 'ArrowDown' },
];

export class Keyboard {
  private lanes: Lane[] = [1, 1];
  private jumps = [false, false];
  private held = new Set<string>();

  constructor(private players: 1 | 2) {
    addEventListener('keydown', this.down);
    addEventListener('keyup', this.up);
  }

  dispose() {
    removeEventListener('keydown', this.down);
    removeEventListener('keyup', this.up);
  }

  private down = (e: KeyboardEvent) => {
    if (e.repeat) return;
    this.held.add(e.code);
    KEYS.forEach((k, i) => {
      const p = this.players === 1 ? 0 : i;
      if (e.code === k.left) this.lanes[p] = Math.max(0, this.lanes[p] - 1) as Lane;
      if (e.code === k.right) this.lanes[p] = Math.min(2, this.lanes[p] + 1) as Lane;
      if (e.code === k.jump) this.jumps[p] = true;
    });
  };
  private up = (e: KeyboardEvent) => void this.held.delete(e.code);

  command(i: number): Command {
    const jump = this.jumps[i];
    this.jumps[i] = false;
    const keys = this.players === 1 ? KEYS : [KEYS[i]];
    return { lane: this.lanes[i], jump, crouch: keys.some((k) => this.held.has(k.crouch)) };
  }
}
