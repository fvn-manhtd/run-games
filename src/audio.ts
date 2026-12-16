import type { Settings } from './storage';

const NOTE = (n: number) => 440 * 2 ** ((n - 69) / 12);
const MELODY = [72, 0, 76, 79, 0, 76, 74, 0, 72, 0, 74, 76, 0, 72, 69, 0, 67, 0, 69, 72, 0, 74, 76, 0, 79, 0, 76, 74, 72, 0, 0, 0];
const BASS = [48, 55, 45, 52, 41, 48, 43, 50];

export class GameAudio {
  private ctx: AudioContext | null = null;
  private musicGain: GainNode | null = null;
  private timer = 0;
  private next = 0;
  private beat = 0;

  constructor(private settings: () => Settings) {}

  /** Gọi từ một cú bấm, vì trình duyệt chặn âm thanh tự phát */
  unlock() {
    this.ctx ??= new AudioContext();
    void this.ctx.resume();
  }

  private tone(freq: number, at: number, len: number, vol: number, type: OscillatorType = 'triangle', to?: number, out?: AudioNode) {
    const c = this.ctx!;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, at);
    if (to) o.frequency.exponentialRampToValueAtTime(to, at + len);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    o.connect(g).connect(out ?? c.destination);
    o.start(at);
    o.stop(at + len + 0.02);
  }

  play(name: 'jump' | 'coin' | 'hit' | 'right' | 'wrong' | 'finish' | 'tick' | 'go' | 'click') {
    if (!this.ctx || !this.settings().sound) return;
    const t = this.ctx.currentTime;
    const seq = (notes: number[], gap: number, len: number, vol = 0.16) =>
      notes.forEach((n, i) => this.tone(NOTE(n), t + i * gap, len, vol));
    switch (name) {
      case 'jump': return this.tone(300, t, 0.22, 0.14, 'sine', 720);
      case 'coin': return seq([88, 93], 0.06, 0.14, 0.09);
      case 'hit': return this.tone(220, t, 0.35, 0.22, 'sawtooth', 70);
      case 'right': return seq([72, 76, 79, 84], 0.08, 0.25);
      case 'wrong': return seq([67, 64], 0.14, 0.25, 0.12);
      case 'finish': return seq([72, 72, 76, 79, 76, 79, 84], 0.13, 0.35);
      case 'tick': return this.tone(NOTE(72), t, 0.15, 0.16);
      case 'go': return this.tone(NOTE(84), t, 0.45, 0.18);
      case 'click': return this.tone(NOTE(79), t, 0.08, 0.1);
    }
  }

  startMusic() {
    this.stopMusic();
    if (!this.ctx || !this.settings().music) return;
    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0.5;
    this.musicGain.connect(this.ctx.destination);
    this.next = this.ctx.currentTime + 0.1;
    this.beat = 0;
    this.timer = window.setInterval(() => this.schedule(), 60);
  }

  stopMusic() {
    clearInterval(this.timer);
    this.musicGain?.disconnect();
    this.musicGain = null;
  }

  private schedule() {
    const c = this.ctx!;
    if (!this.musicGain) return;
    const step = 0.17;
    // Tab vừa ngủ dậy: bỏ qua phần nhạc đã lỡ thay vì phát dồn
    if (this.next < c.currentTime - 0.2) this.next = c.currentTime + 0.05;
    while (this.next < c.currentTime + 0.2) {
      const n = MELODY[this.beat % MELODY.length];
      if (n) this.tone(NOTE(n), this.next, 0.2, 0.07, 'triangle', undefined, this.musicGain);
      if (this.beat % 4 === 0) this.tone(NOTE(BASS[(this.beat / 4) % BASS.length]), this.next, 0.4, 0.12, 'sine', undefined, this.musicGain);
      this.beat++;
      this.next += step;
    }
  }

  hasVoice(lang: string) {
    return !!this.voiceFor(lang);
  }

  private voiceFor(lang: string) {
    const code = lang.slice(0, 2);
    const all = window.speechSynthesis?.getVoices().filter((v) => v.lang.toLowerCase().startsWith(code)) ?? [];
    // Ưu tiên giọng chạy trên máy: không gửi gì lên mạng
    return all.find((v) => v.localService && v.lang.replace('_', '-') === lang) ?? all.find((v) => v.localService);
  }

  say(text: string, lang: string) {
    if (!this.settings().voice) return;
    const voice = this.voiceFor(lang);
    if (!voice) return; // thiếu giọng: game vẫn hiện chữ và hình
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.voice = voice;
    u.lang = voice.lang;
    u.rate = 0.9;
    const duck = (v: number) => this.musicGain?.gain.setTargetAtTime(v, this.ctx!.currentTime, 0.1);
    u.onstart = () => duck(0.15);
    u.onend = u.onerror = () => duck(0.5);
    speechSynthesis.speak(u);
  }

  hush() {
    window.speechSynthesis?.cancel();
  }
}
