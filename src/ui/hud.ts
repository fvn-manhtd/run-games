import { STAGES, type Character } from '../config';
import type { GameEvent, Hint, Simulation } from '../game/simulation';
import { PLAYER_COLORS } from '../input/poseTracker';
import { LANE_COLORS } from '../render/models';
import { $, html, setText } from './dom';

const HINTS: Record<Hint, string> = { jump: '⬆️ Nhảy!', crouch: '⬇️ Cúi!', left: '⬅️ Sang trái', right: '➡️ Sang phải' };

export function faceHtml(c: Character, face: string | null) {
  return face ? `<div class="face" style="background-image:url('${face}')"></div>` : `<div class="face"><span>${c.icon}</span></div>`;
}

export class Hud {
  readonly el: HTMLElement;
  private who: HTMLElement[];
  private hints: HTMLElement[];
  private quiz: HTMLElement;
  private quizGate = 0;
  private quizHide = 0;

  constructor(private sim: Simulation, chars: Character[], faces: (string | null)[], onPause: () => void) {
    const { stage, level } = sim.options;
    const title = stage === null ? `♾️ Vô tận · ${level.name}` : `${STAGES[stage].icon} Màn ${stage + 1}: ${STAGES[stage].name}`;
    this.el = html(`<div class="hud">
      ${sim.players.map((p) => `
        <div class="card who p${p.index}">${faceHtml(chars[p.index], faces[p.index])}
          <div><b>${sim.players.length === 2 ? `Bé ${p.index + 1}` : chars[p.index].name}</b>
          <div class="hearts"></div><div class="nums"><span class="coin"></span> <span class="c"></span> · <span class="s"></span> điểm</div></div>
        </div>`).join('')}
      <div class="card goal"><div>${title}</div>${sim.progress === null ? '' : '<div class="bar"><i></i></div>'}</div>
      <div class="card quiz" hidden aria-live="polite"></div>
      ${sim.players.map((p) => `<div class="hint" style="left:${this.column(p.index)}%"></div>`).join('')}
      <button class="btn pause" aria-label="Tạm dừng">⏸ Dừng</button>
    </div>`);
    this.who = [...this.el.querySelectorAll<HTMLElement>('.who')];
    this.hints = [...this.el.querySelectorAll<HTMLElement>('.hint')];
    this.quiz = $(this.el, '.quiz');
    $(this.el, '.pause').onclick = onPause;
  }

  private column(i: number) {
    return this.sim.players.length === 1 ? 50 : i === 0 ? 30 : 70;
  }

  update() {
    const { sim } = this;
    sim.players.forEach((p, i) => {
      const max = sim.options.level.hearts;
      setText($(this.who[i], '.hearts'), max === Infinity ? '💛 Không giới hạn' : '❤️'.repeat(p.hearts) + '🤍'.repeat(max - p.hearts));
      setText($(this.who[i], '.c'), String(p.coins));
      setText($(this.who[i], '.s'), String(sim.score(p)));
      // Đang có câu hỏi thì không gợi ý động tác, để bé tập trung chọn làn
      const hint = sim.activeGate ? null : sim.hintFor(p);
      setText(this.hints[i], hint ? HINTS[hint] : '');
    });
    const bar = this.el.querySelector<HTMLElement>('.goal .bar i');
    if (bar) bar.style.width = `${(sim.progress ?? 0) * 100}%`;
    this.updateQuiz();
  }

  private updateQuiz() {
    if (this.quiz.hidden) return;
    if (this.quizHide && performance.now() > this.quizHide) {
      this.quiz.hidden = true;
      return;
    }
    if (this.quizHide) return;
    this.quiz.querySelectorAll<HTMLElement>('.at').forEach((at, lane) => {
      const here = this.sim.players.filter((p) => p.status === 'running' && p.lane === lane);
      const key = here.map((p) => p.index).join();
      if (at.dataset.key === key) return;
      at.dataset.key = key;
      at.innerHTML = here.map((p) => `<i style="background:${PLAYER_COLORS[p.index]}"></i>`).join('');
    });
  }

  handle(events: GameEvent[]) {
    for (const e of events) {
      if (e.type === 'question') this.showQuiz(e.gate.id, e.gate.question);
      else if (e.type === 'answer') {
        if (e.gate.id === this.quizGate) {
          const q = e.gate.question;
          // Chờ mọi bé qua cổng rồi mới lộ đáp án
          const waiting = this.sim.players.some((p) => p.status === 'running' && p.dist < e.gate.pos);
          if (!waiting) {
            this.quiz.classList.add('done');
            this.quiz.querySelectorAll('.answer')[q.correct].classList.add('right');
            this.quizHide = performance.now() + 1300;
          }
        }
        this.toast(e.player, e.right ? 'Đúng rồi! +5 <span class="coin"></span>' : 'Gần đúng rồi!');
      } else if (e.type === 'hit') {
        const el = this.who[e.player];
        el.classList.remove('shake');
        void el.offsetWidth;
        el.classList.add('shake');
        this.toast(e.player, e.lostCoins ? `Ối! −${e.lostCoins} <span class="coin"></span>` : 'Ối!');
      } else if (e.type === 'finish') this.toast(e.player, 'Giỏi quá! 🎉');
      else if (e.type === 'out') this.toast(e.player, 'Nghỉ chút nhé!');
    }
  }

  private showQuiz(id: number, q: { title: string; prompt: string; note?: string; options: string[] }) {
    this.quizGate = id;
    this.quizHide = 0;
    this.quiz.className = 'card quiz';
    this.quiz.hidden = false;
    this.quiz.innerHTML = `<div class="ask">${q.title}</div><div class="prompt">${q.prompt}</div>
      ${q.note ? `<div class="note">${q.note}</div>` : ''}
      <div class="answers">${q.options.map((o, i) => `<div class="answer" style="--lane:${LANE_COLORS[i]}">
        <div class="${[...o].length > 4 ? 'long' : ''}">${o}</div><div class="at"></div></div>`).join('')}</div>`;
  }

  private toast(player: number, text: string) {
    const t = html(`<div class="toast" style="left:${this.column(player)}%">${text}</div>`);
    this.el.append(t);
    setTimeout(() => t.remove(), 1300);
  }
}

