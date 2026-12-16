import { CHARACTERS } from './config';
import { SUBJECTS, type Subject } from './learning/questions';

export interface Settings {
  subjects: Subject[];
  breakMinutes: number;
  music: boolean;
  sound: boolean;
  voice: boolean;
}
export interface Save {
  coins: number;
  best: Record<string, number>; // `${stage|'endless'}-${level}`
  stars: Record<string, number>; // `${stage}-${level}`
  owned: string[];
  chars: [string, string];
  settings: Settings;
}

const KEY = 'chay-cung-khung-long';
const fresh = (): Save => ({
  coins: 0, best: {}, stars: {}, owned: ['bunny'], chars: ['bunny', 'bunny'],
  settings: { subjects: ['math', 'letters', 'english', 'japanese'], breakMinutes: 15, music: true, sound: true, voice: true },
});

function numbers(v: unknown): Record<string, number> {
  if (!v || typeof v !== 'object') return {};
  return Object.fromEntries(Object.entries(v).filter((e): e is [string, number] => Number.isFinite(e[1])));
}

/** Đọc dữ liệu lưu; phần nào hỏng thì dùng mặc định */
export function parseSave(raw: string | null): Save {
  const d = fresh();
  let v: any;
  try {
    v = JSON.parse(raw ?? 'null');
  } catch {
    return d;
  }
  if (!v || typeof v !== 'object') return d;
  const ids = CHARACTERS.map((c) => c.id);
  const owned = [...new Set(['bunny', ...(Array.isArray(v.owned) ? v.owned.filter((i: string) => ids.includes(i)) : [])])];
  const own = (i: unknown) => (owned.includes(i as string) ? (i as string) : 'bunny');
  const s = v.settings ?? {};
  const bool = (x: unknown, def: boolean) => (typeof x === 'boolean' ? x : def);
  return {
    coins: Number.isFinite(v.coins) ? Math.max(0, Math.floor(v.coins)) : 0,
    best: numbers(v.best),
    stars: numbers(v.stars),
    owned,
    chars: [own(v.chars?.[0]), own(v.chars?.[1])],
    settings: {
      subjects: Array.isArray(s.subjects) ? SUBJECTS.map((x) => x.id).filter((i) => s.subjects.includes(i)) : d.settings.subjects,
      breakMinutes: Number.isFinite(s.breakMinutes) ? Math.min(60, Math.max(5, s.breakMinutes)) : 15,
      music: bool(s.music, true), sound: bool(s.sound, true), voice: bool(s.voice, true),
    },
  };
}

export function loadSave(): Save {
  try {
    return parseSave(localStorage.getItem(KEY));
  } catch {
    return fresh();
  }
}
export function writeSave(s: Save) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // Chế độ ẩn danh có thể chặn lưu; game vẫn chơi được
  }
}
