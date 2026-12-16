import '@fontsource/baloo-2/500.css';
import '@fontsource/baloo-2/600.css';
import '@fontsource/baloo-2/700.css';
import '@fontsource/baloo-2/800.css';
import './ui/style.css';
import { GameAudio } from './audio';
import { CHARACTERS, LEVELS, STAGES, type LevelId } from './config';
import { autopilot } from './game/autopilot';
import { Simulation, type Command, type GameEvent } from './game/simulation';
import { CameraError, closeCamera, openCamera } from './input/camera';
import { Keyboard } from './input/keyboard';
import { PoseTracker, type Advice } from './input/poseTracker';
import { SUBJECTS } from './learning/questions';
import { Stage3D } from './render/world';
import { loadSave, writeSave } from './storage';
import { $, html, setText, wait } from './ui/dom';
import { faceHtml, Hud } from './ui/hud';

const params = new URLSearchParams(location.search);
const DEBUG = params.get('debug') === '1';
/** ?debug=1&fast=8 chạy nhanh 8 lần để kiểm thử */
const FAST = DEBUG ? Math.max(1, Number(params.get('fast')) || 1) : 1;
const STEP = 1 / 60;
const LOST_MS = 1000;

const ui = document.getElementById('ui')!;
const save = loadSave();
const audio = new GameAudio(() => save.settings);
const stage3d = new Stage3D(document.getElementById('scene') as HTMLCanvasElement);

const choice = { players: 1 as 1 | 2, level: 'easy' as LevelId, stage: 0 as number | null };
let stream: MediaStream | null = null;
let tracker: PoseTracker | null = null;
let keyboard: Keyboard | null = null;
/** Đã thử động tác chưa; 'basic' = đã thử trừ cúi */
let practiced: 'none' | 'basic' | 'all' = 'none';
let safetyShown = false;
let playedMs = 0; // thời gian chơi từ lần nghỉ gần nhất

// --- Vòng lặp chính -------------------------------------------------------

interface Run {
  sim: Simulation;
  control: (i: number) => Command;
  hud: Hud | null;
  paused: boolean;
  /** Dừng vì không thấy bé */
  lost: boolean;
  seenSince: number;
  acc: number;
  done: boolean;
}
let run: Run | null = null;
/** Việc của màn hình hiện tại, chạy mỗi khung hình */
let onFrame: ((now: number) => void) | null = null;
let lastFrame = performance.now();
let fps = 60;
const debugBox = DEBUG ? document.body.appendChild(html('<div class="debug"></div>')) : null;

function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - lastFrame) / 1000);
  if (dt > 0) fps += (1 / dt - fps) * 0.05;
  lastFrame = now;
  const r = run;
  // Màn căn chỉnh che kín cảnh 3D: dành sức máy cho nhận diện
  const covered = ui.firstElementChild?.classList.contains('setup');
  if (r && !r.paused && !r.done && !covered) {
    if (r.hud && tracker) checkPresence(r, now);
    if (!r.lost) advance(r, dt);
  }
  if (!covered) stage3d.render(r && (r.paused || r.lost) ? 0.0001 : dt);
  onFrame?.(now);
  if (debugBox) showDebug();
}

function advance(r: Run, dt: number) {
  r.acc += dt * FAST;
  if (r.acc < STEP) return;
  const commands = r.sim.players.map((_, i) => r.control(i));
  const events: GameEvent[] = [];
  while (r.acc >= STEP) {
    r.acc -= STEP;
    r.sim.step(STEP, commands);
    events.push(...r.sim.drainEvents());
    for (const c of commands) c.jump = false; // mỗi cú nhảy chỉ tính một lần
  }
  stage3d.handle(events);
  if (r.hud) {
    playedMs += dt * 1000;
    r.hud.handle(events);
    r.hud.update();
    for (const e of events) sound(e);
  }
  if (r.sim.over) {
    r.done = true;
    if (r.hud) void finishRun(r);
    else startDemo();
  }
}

function sound(e: GameEvent) {
  if (e.type === 'question') audio.say(e.gate.question.say.text, e.gate.question.say.lang);
  else if (e.type === 'answer') audio.play(e.right ? 'right' : 'wrong');
  else if (e.type === 'out') audio.play('wrong');
  else audio.play(e.type);
}

function checkPresence(r: Run, now: number) {
  const active = r.sim.players.filter((p) => p.status === 'running').map((p) => tracker!.players[p.index]);
  const missing = active.some((t) => now - t.lastSeen > (r.lost ? 250 : LOST_MS));
  if (!r.lost && missing) {
    r.lost = true;
    r.seenSince = 0;
    r.hud!.el.append(html('<div class="center veil lost"><div class="card sheet"><h2>Đứng vào khung hình nhé!</h2><p>Game đang chờ bé. Lùi lại để camera thấy từ đầu tới đầu gối.</p></div></div>'));
  } else if (r.lost) {
    r.seenSince = missing ? 0 : r.seenSince || now;
    if (r.seenSince && now - r.seenSince > 900) {
      r.lost = false;
      $(r.hud!.el, '.lost').remove();
    }
  }
}

function showDebug() {
  const lines = [`fps ${fps.toFixed(0)}  draw ${stage3d.drawCalls}`];
  if (tracker) {
    lines.push(`nhận diện ${tracker.rate.toFixed(0)}/s  ${tracker.cost.toFixed(1)} ms`);
    tracker.players.forEach((p, i) => {
      const s = p.state;
      lines.push(`bé ${i + 1}: ${p.sample ? 'thấy' : 'mất'} ${s ? `làn ${s.lane} lệch ${s.offset.toFixed(2)} lên ${s.lift.toFixed(2)} hạ ${s.drop.toFixed(2)} ${s.crouch ? 'CÚI' : ''} nhảy x${p.jumpCount}` : p.advice}`);
    });
  }
  setText(debugBox!, lines.join('\n'));
}

// --- Màn hình -------------------------------------------------------------

function show(el: HTMLElement) {
  onFrame = null;
  ui.replaceChildren(el);
  return el;
}
const chars = () => save.chars.map((id) => CHARACTERS.find((c) => c.id === id)!);
const seed = () => Math.floor(Math.random() * 2 ** 31);

function startDemo() {
  const ai = autopilot();
  const sim = new Simulation({ level: LEVELS.medium, players: choice.players, stage: choice.stage, seed: seed(), subjects: [] });
  run = { sim, control: (i) => ai(sim, sim.players[i]), hud: null, paused: false, lost: false, seenSince: 0, acc: 0, done: false };
  stage3d.load(sim, chars());
}

function stopInput() {
  tracker?.stop();
  tracker = null;
  closeCamera(stream);
  stream = null;
  keyboard?.dispose();
  keyboard = null;
}

function menu() {
  stopInput();
  audio.stopMusic();
  audio.hush();
  startDemo();
  const starText = (s: number) => {
    const n = save.stars[`${s}-${choice.level}`] ?? 0;
    return n ? '⭐'.repeat(n) : '';
  };
  const el = show(html(`<div class="menu">
    <header><h1 class="logo">Chạy Cùng<br><b>Khủng Long</b></h1>
      <div class="row"><div class="card wallet"><span class="coin"></span> ${save.coins}</div>
        <button class="btn" data-go="shop">Nhân vật</button><button class="btn" data-go="parents">Phụ huynh</button></div></header>
    <main class="card panel">
      <div class="pick"><span>Mấy bé chơi?</span><div class="opts" data-k="players">
        <button class="opt" data-v="1"><i>🧒</i>Một bé</button><button class="opt" data-v="2"><i>🧒👧</i>Hai bé đua nhau</button></div></div>
      <div class="pick"><span>Độ khó</span><div class="opts" data-k="level">
        ${Object.values(LEVELS).map((l) => `<button class="opt" data-v="${l.id}"><i>${l.icon}</i><div>${l.name}<small>${l.age}</small></div></button>`).join('')}</div></div>
      <div class="pick"><span>Chạy ở đâu?</span><div class="opts stages" data-k="stage">
        ${STAGES.map((s, i) => `<button class="opt" data-v="${i}"><i>${s.icon}</i>${s.name}<small data-star="${i}"></small></button>`).join('')}
        <button class="opt" data-v="endless"><i>♾️</i>Vô tận<small data-best></small></button></div></div>
      <div class="go"><button class="btn main" data-go="play">Chơi nào!</button>
        ${DEBUG ? '<button class="btn" data-go="keys">Chơi bằng phím</button>' : ''}</div>
    </main></div>`));

  const paint = () => {
    el.querySelectorAll<HTMLElement>('.opts').forEach((g) => {
      const now = String(choice[g.dataset.k as keyof typeof choice] ?? 'endless');
      g.querySelectorAll<HTMLElement>('.opt').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === now)));
    });
    el.querySelectorAll<HTMLElement>('[data-star]').forEach((s) => setText(s, starText(Number(s.dataset.star))));
    const best = save.best[`endless-${choice.level}`];
    setText($(el, '[data-best]'), best ? `Kỷ lục ${best}` : '');
  };
  paint();
  el.onclick = (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (!b) return;
    audio.unlock();
    audio.play('click');
    const { v, go } = b.dataset;
    if (v) {
      const k = b.parentElement!.dataset.k;
      if (k === 'players') choice.players = Number(v) as 1 | 2;
      if (k === 'level') choice.level = v as LevelId;
      if (k === 'stage') choice.stage = v === 'endless' ? null : Number(v);
      paint();
      if (k !== 'level') startDemo();
    }
    if (go === 'shop') shop();
    if (go === 'parents') parents();
    if (go === 'play') void setup();
    if (go === 'keys') {
      keyboard = new Keyboard(choice.players);
      void play();
    }
  };
}

function shop() {
  const el = show(html('<div class="center veil"><div class="card sheet"></div></div>'));
  const paint = () => {
    $(el, '.sheet').innerHTML = `<h2>Nhân vật</h2><p>Bé đang có <b><span class="coin"></span> ${save.coins}</b>. Chạy và trả lời đúng để có thêm.</p>
      <div class="shop">${CHARACTERS.map((c) => `<div class="item"><i>${c.icon}</i><b>${c.name}</b>${
        save.owned.includes(c.id)
          ? `<div class="row">${[0, 1].map((p) => `<button class="btn p${p}" data-p="${p}" data-id="${c.id}" aria-pressed="${save.chars[p] === c.id}">Bé ${p + 1}</button>`).join('')}</div>`
          : `<button class="btn" data-buy="${c.id}" ${save.coins < c.price ? 'disabled' : ''}><span class="coin"></span> ${c.price}</button>`
      }</div>`).join('')}</div>
      <div class="row"><button class="btn main" data-back>Xong</button></div>`;
  };
  paint();
  el.onclick = (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (!b) return;
    audio.play('click');
    if ('back' in b.dataset) return menu();
    if (b.dataset.buy) {
      const c = CHARACTERS.find((x) => x.id === b.dataset.buy)!;
      if (save.coins < c.price) return;
      save.coins -= c.price;
      save.owned.push(c.id);
      save.chars[0] = c.id;
      audio.play('right');
    } else if (b.dataset.p) save.chars[Number(b.dataset.p)] = b.dataset.id!;
    writeSave(save);
    paint();
  };
}

function parents() {
  const s = save.settings;
  const check = (id: string, on: boolean, text: string) => `<label><input type="checkbox" data-id="${id}" ${on ? 'checked' : ''}> ${text}</label>`;
  const el = show(html(`<div class="center veil"><div class="card sheet"><h2>Dành cho phụ huynh</h2>
    <div class="settings"><h3>Bé học gì trong lúc chạy?</h3>
      ${SUBJECTS.map((x) => check(x.id, s.subjects.includes(x.id), `${x.icon} ${x.name} ${audio.hasVoice(x.lang) ? '' : '<small>(máy chưa có giọng đọc, chỉ hiện chữ và hình)</small>'}`)).join('')}
      <h3>Âm thanh</h3>${check('music', s.music, 'Nhạc nền')}${check('sound', s.sound, 'Tiếng động')}${check('voice', s.voice, 'Đọc câu hỏi')}
      <h3>Nhắc nghỉ sau <output>${s.breakMinutes}</output> phút chơi</h3>
      <label><input type="range" min="5" max="60" step="5" value="${s.breakMinutes}" aria-label="Số phút chơi trước khi nhắc nghỉ"></label>
      <h3>Riêng tư</h3><p>Hình ảnh camera được xử lý ngay trên máy này, không lưu lại và không gửi đi đâu.</p></div>
    <div class="row"><button class="btn main">Xong</button></div></div></div>`));
  el.oninput = (e) => {
    const t = e.target as HTMLInputElement;
    if (t.type === 'range') {
      s.breakMinutes = Number(t.value);
      setText($(el, 'output'), t.value);
    } else {
      const id = t.dataset.id!;
      if (id === 'music' || id === 'sound' || id === 'voice') s[id] = t.checked;
      else s.subjects = SUBJECTS.map((x) => x.id).filter((x) => (x === id ? t.checked : s.subjects.includes(x)));
    }
    writeSave(save);
  };
  $(el, 'button').onclick = menu;
}

/** Hộp thông báo có nút; trả về data-go của nút được bấm */
function ask(markup: string): Promise<string> {
  const el = show(html(`<div class="center veil"><div class="card sheet">${markup}</div></div>`));
  return new Promise((resolve) => {
    el.onclick = (e) => {
      const go = (e.target as HTMLElement).closest('button')?.dataset.go;
      if (!go) return;
      audio.unlock();
      audio.play('click');
      resolve(go);
    };
  });
}

async function setup() {
  if (!safetyShown) {
    const go = await ask(`<h2>Chuẩn bị chỗ chơi</h2>
      <p>🧹 Dọn trống khoảng 2 mét quanh bé, tránh bàn ghế và sàn trơn.</p>
      <p>📷 Đặt camera ngang ngực bé. Bé đứng cách 1,5 đến 2 mét.</p>
      ${choice.players === 2 ? '<p>↔️ Hai bé đứng cách nhau một sải tay: Bé 1 bên trái, Bé 2 bên phải.</p>' : ''}
      <p>👨‍👩‍👧 Người lớn ở gần trong lúc bé chơi nhé.</p>
      <div class="row"><button class="btn" data-go="back">Quay lại</button><button class="btn main" data-go="ok">Sẵn sàng</button></div>`);
    if (go === 'back') return menu();
    safetyShown = true;
  }
  const loading = show(html('<div class="center veil"><div class="card sheet"><h2>Đang mở camera…</h2><p>Nếu trình duyệt hỏi, hãy chọn "Cho phép".</p></div></div>'));
  try {
    stopInput();
    stream = await openCamera();
    const video = document.createElement('video');
    video.muted = video.playsInline = true;
    video.srcObject = stream;
    await video.play();
    $(loading, 'h2').textContent = 'Đang chuẩn bị nhận diện…';
    tracker = new PoseTracker(video, choice.players);
    await tracker.load();
    tracker.resetCalibration(); // giờ mới biết tỉ lệ khung hình thật
    stream.getVideoTracks()[0].onended = () => void cameraFailed('Camera vừa bị ngắt. Hãy kiểm tra dây cắm rồi thử lại.');
    tracker.start();
  } catch (e) {
    console.error(e);
    return cameraFailed(e instanceof CameraError ? e.message : 'Không tải được phần nhận diện động tác. Hãy tải lại trang, hoặc dùng Chrome hay Edge bản mới.');
  }
  await calibrate();
}

async function cameraFailed(message: string) {
  run = null;
  audio.stopMusic();
  stopInput();
  startDemo();
  const go = await ask(`<h2>Chưa dùng được camera</h2><p>${message}</p>
    <div class="row"><button class="btn" data-go="back">Về menu</button><button class="btn main" data-go="retry">Thử lại</button></div>`);
  if (go === 'retry') void setup();
  else menu();
}

const ADVICE: Record<Advice, string> = {
  ok: 'Đứng yên nào…', missing: 'Chưa thấy bé', closer: 'Lại gần hơn', farther: 'Lùi ra xa một chút',
};

function mirror(title: string, t: PoseTracker, tools: string) {
  const el = show(html(`<div class="setup"><h2>${title}</h2><div class="mirror"></div>
    <div class="status">${t.players.map((_, i) => `<div class="card p${i}"><div class="msg"></div><div class="bar"><i></i></div></div>`).join('')}</div>
    <div class="tools row">${tools}</div></div>`));
  const canvas = document.createElement('canvas');
  $(el, '.mirror').append(t.video, canvas);
  void t.video.play();
  t.setOverlay(canvas);
  return el;
}

async function calibrate() {
  const t = tracker!;
  t.resetCalibration();
  const el = mirror(choice.players === 2 ? 'Hai bé đứng vào hai bên nhé!' : 'Đứng vào giữa nhé!', t, '<button class="btn" data-go="back">Quay lại</button>');
  const cards = [...el.querySelectorAll<HTMLElement>('.status .card')];
  const ok = await new Promise<boolean>((resolve) => {
    $(el, '[data-go=back]').onclick = () => resolve(false);
    onFrame = () => {
      if (tracker !== t) return resolve(false);
      t.players.forEach((p, i) => {
        const name = choice.players === 2 ? `Bé ${i + 1}: ` : '';
        setText($(cards[i], '.msg'), name + (p.detector ? 'Xong! 👍' : ADVICE[p.advice]));
        $(cards[i], '.bar i').style.width = `${(p.detector ? 1 : p.calibrator.progress) * 100}%`;
      });
      if (t.calibrated) resolve(true);
    };
  });
  if (tracker !== t) return;
  if (!ok) return menu();
  audio.play('right');
  if (practiced === 'all' || (practiced === 'basic' && !LEVELS[choice.level].duck)) await wait(500);
  else if (!(await practice(t))) return tracker === t ? menu() : undefined;
  if (tracker === t) await play();
}

/** Cho bé thử từng động tác trước lượt đầu tiên */
async function practice(t: PoseTracker): Promise<boolean> {
  const { duck } = LEVELS[choice.level];
  const el = mirror(duck ? 'Thử nhảy, cúi và bước sang hai bên!' : 'Thử nhảy và bước sang hai bên!', t, '<button class="btn" data-go="back">Quay lại</button><button class="btn" data-go="skip">Bỏ qua</button>');
  const cards = [...el.querySelectorAll<HTMLElement>('.status .card')];
  const moves = ['Nhảy', 'Trái', 'Phải', ...(duck ? ['Cúi'] : [])];
  const done = t.players.map(() => moves.map(() => false));
  cards.forEach((c, i) => {
    $(c, '.msg').innerHTML = `${choice.players === 2 ? `Bé ${i + 1}` : ''}<div class="todo">${moves.map((m) => `<span>${m}</span>`).join('')}</div>`;
    $(c, '.bar').remove();
  });
  const start = t.players.map((p) => p.jumpCount);
  const result = await new Promise<boolean>((resolve) => {
    $(el, '[data-go=back]').onclick = () => resolve(false);
    $(el, '[data-go=skip]').onclick = () => resolve(true);
    onFrame = () => {
      if (tracker !== t) return resolve(false);
      t.players.forEach((p, i) => {
        const s = p.state;
        if (!s) return;
        [p.jumpCount > start[i], s.lane === 0, s.lane === 2, s.crouch].forEach((hit, k) => {
          if (k >= moves.length || !hit || done[i][k]) return;
          done[i][k] = true;
          const tag = cards[i].querySelectorAll('.todo span')[k];
          tag.classList.add('ok');
          tag.textContent = `✔ ${moves[k]}`;
          audio.play('coin');
        });
      });
      if (done.every((d) => d.every(Boolean))) resolve(true);
    };
  });
  if (result) practiced = duck ? 'all' : 'basic';
  return result;
}

/**
 * Khung camera nhỏ ở góc. Màn nào cần nhận diện thì phải chứa thẻ video:
 * trình duyệt tự tạm dừng video bị gỡ khỏi trang, nhận diện sẽ đứng theo.
 */
function addPip(el: HTMLElement, t: PoseTracker) {
  const pip = html('<div class="pip"></div>');
  const canvas = document.createElement('canvas');
  pip.append(t.video, canvas);
  el.append(pip);
  void t.video.play();
  t.setOverlay(canvas);
}

async function play() {
  const input = tracker ?? keyboard;
  if (!input) return menu();
  const sim = new Simulation({
    level: LEVELS[choice.level], players: choice.players, stage: choice.stage, seed: seed(), subjects: save.settings.subjects,
  });
  const faces = sim.players.map((_, i) => tracker?.players[i].face ?? null);
  const hud = new Hud(sim, chars(), faces, () => pause(r));
  const r: Run = { sim, control: (i) => input.command(i), hud, paused: true, lost: false, seenSince: 0, acc: 0, done: false };
  run = r;
  stage3d.load(sim, chars());
  hud.update();
  show(hud.el);
  if (tracker) addPip(hud.el, tracker);
  if (!(await countdown(r))) return;
  for (let i = 0; i < sim.players.length; i++) input.command(i); // bỏ cú nhảy trong lúc đếm
  r.paused = false;
  audio.startMusic();
}

async function countdown(r: Run): Promise<boolean> {
  for (const text of ['3', '2', '1', 'Chạy!']) {
    const c = html(`<div class="center"><div class="count">${text}</div></div>`);
    r.hud!.el.append(c);
    audio.play(text === 'Chạy!' ? 'go' : 'tick');
    await wait((text === 'Chạy!' ? 500 : 750) / FAST);
    c.remove();
    if (run !== r) return false;
  }
  return true;
}

function pause(r: Run) {
  if (r !== run || r.paused || r.done) return;
  r.paused = true;
  audio.stopMusic();
  audio.hush();
  const el = html(`<div class="center veil" style="pointer-events:auto"><div class="card sheet"><h2>Tạm dừng</h2>
    <div class="row"><button class="btn" data-go="menu">Về menu</button>
    ${tracker ? '<button class="btn" data-go="again">Căn chỉnh lại</button>' : ''}
    <button class="btn main" data-go="resume">Chơi tiếp</button></div></div></div>`);
  r.hud!.el.append(el);
  el.onclick = async (e) => {
    const go = (e.target as HTMLElement).closest('button')?.dataset.go;
    if (go === 'menu') menu();
    if (go === 'again') {
      run = null;
      void calibrate();
    }
    if (go === 'resume') {
      el.remove();
      if (!(await countdown(r))) return;
      r.paused = false;
      audio.startMusic();
    }
  };
}

async function finishRun(r: Run) {
  audio.stopMusic();
  const { sim } = r;
  const { stage, level } = sim.options;
  const earned = sim.players.reduce((s, p) => s + p.coins, 0);
  const key = `${stage ?? 'endless'}-${level.id}`;
  const top = Math.max(...sim.players.map((p) => sim.score(p)));
  const record = top > (save.best[key] ?? 0);
  save.coins += earned;
  if (record) save.best[key] = top;
  if (stage !== null) save.stars[key] = Math.max(save.stars[key] ?? 0, ...sim.players.map((p) => sim.stars(p)));
  writeSave(save);
  await wait(1800 / FAST); // để bé ăn mừng một chút
  if (run !== r) return;

  const anyFinished = sim.players.some((p) => p.status === 'finished');
  const two = sim.players.length === 2;
  const title = two ? 'Cả hai bé đều giỏi!' : anyFinished ? 'Giỏi quá!' : 'Bé đã cố gắng lắm!';
  const next = stage !== null && anyFinished && stage < STAGES.length - 1;
  const faces = sim.players.map((_, i) => tracker?.players[i]?.face ?? null);
  const body = `<h2>${title}</h2><div class="results">${sim.players.map((p, i) => `
      <div class="result who-${i}" style="--c:var(--p${i + 1})">${faceHtml(chars()[i], faces[i])}
        ${two ? `<b>Bé ${i + 1}${p.finishOrder === 1 && stage !== null && sim.players[1 - i].finishOrder !== 1 ? ' · về đích trước 🏁' : ''}</b>` : ''}
        ${stage === null ? '' : `<div class="stars">${[0, 1, 2].map((k) => `<span class="${k < sim.stars(p) ? '' : 'off'}">⭐</span>`).join('')}</div>`}
        <div class="big">${sim.score(p)}</div><div>điểm</div>
        <p><span class="coin"></span> ${p.coins}${p.answered ? ` · Đúng ${p.correct}/${p.answered} câu` : ''}</p></div>`).join('')}</div>
    ${record ? '<p><b>🏆 Kỷ lục mới!</b></p>' : ''}
    ${tracker ? '<p>🙌 Giơ hai tay lên cao để chơi tiếp</p>' : ''}
    <div class="row"><button class="btn" data-go="menu">Về menu</button>
      <button class="btn ${next ? '' : 'main'}" data-go="again">Chơi lại</button>
      ${next ? '<button class="btn main" data-go="next">Màn tiếp theo</button>' : ''}</div>`;

  if (playedMs >= save.settings.breakMinutes * 60_000) {
    await ask(`<h2>Nghỉ một chút nhé! 💧</h2><p>Bé đã vận động ${Math.round(playedMs / 60_000)} phút rồi. Uống nước và ngồi nghỉ vài phút, khủng long sẽ chờ bé.</p>
      <div class="row"><button class="btn main" data-go="ok">Bé nghỉ xong rồi</button></div>`);
    playedMs = 0;
    if (run !== r) return;
  }
  const answer = ask(body);
  if (tracker) addPip(ui.firstElementChild as HTMLElement, tracker);
  const shownAt = performance.now();
  const hands = new Promise<string>((resolve) => {
    onFrame = (now) => {
      if (tracker?.players.some((p) => p.handsUpSince && now - Math.max(p.handsUpSince, shownAt + 1500) > 1000)) resolve(next ? 'next' : 'again');
    };
  });
  const go = await Promise.race([answer, hands]);
  onFrame = null;
  if (run !== r) return;
  if (go === 'menu') return menu();
  if (go === 'next') choice.stage = stage! + 1;
  if (tracker) await calibrate();
  else await play();
}

addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && run?.hud) pause(run);
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && run?.hud) pause(run);
});

if (DEBUG) Object.assign(window, { __game: { get run() { return run; }, get tracker() { return tracker; }, save, get fps() { return fps; } } });

// Chữ trên cổng câu hỏi vẽ bằng canvas nên cần có font trước
void Promise.allSettled(['800 20px "Baloo 2"', '700 20px "Baloo 2"'].map((f) => document.fonts.load(f, 'ĂÂĐÊÔƠƯ Bé'))).then(() => {
  menu();
  requestAnimationFrame(frame);
});
