import type { LevelId } from '../config';
import { pick, randInt, shuffle, type Rng } from '../rng';
import { EN_WORDS, JA_WORDS, VI_LETTERS, VI_SPELL, type Word } from './words';

export type Subject = 'math' | 'letters' | 'english' | 'japanese';

export const SUBJECTS: { id: Subject; name: string; icon: string; lang: string }[] = [
  { id: 'math', name: 'Toán', icon: '🔢', lang: 'vi-VN' },
  { id: 'letters', name: 'Chữ cái tiếng Việt', icon: '🔤', lang: 'vi-VN' },
  { id: 'english', name: 'Tiếng Anh', icon: '🇬🇧', lang: 'en-US' },
  { id: 'japanese', name: 'Tiếng Nhật', icon: '🇯🇵', lang: 'ja-JP' },
];

export interface Question {
  subject: Subject;
  title: string;
  prompt: string;
  note?: string;
  say: { text: string; lang: string };
  options: [string, string, string];
  correct: 0 | 1 | 2;
}

function build(rng: Rng, q: Omit<Question, 'options' | 'correct'>, right: string, wrong: string[]): Question {
  const options = shuffle(rng, [right, ...wrong.slice(0, 2)]) as [string, string, string];
  return { ...q, options, correct: options.indexOf(right) as 0 | 1 | 2 };
}

/** Hai số sai, gần đáp án, không trùng và không âm */
function nearby(rng: Rng, n: number, spread: number, min = 0): string[] {
  const pool: number[] = [];
  for (let d = -spread; d <= spread; d++) if (d !== 0 && n + d >= min) pool.push(n + d);
  return shuffle(rng, pool).slice(0, 2).map(String);
}

function math(rng: Rng, level: LevelId): Question {
  const base = { subject: 'math' as const };
  if (level === 'easy') {
    const n = randInt(rng, 1, 5);
    const thing = pick(rng, ['🍎', '🐤', '⭐', '🎈', '🐟', '🍓']);
    return build(
      rng,
      { ...base, title: 'Có mấy hình?', prompt: thing.repeat(n), say: { text: 'Có mấy hình?', lang: 'vi-VN' } },
      String(n),
      nearby(rng, n, 2, 1),
    );
  }
  let a: number, b: number, sign: string, word: string, result: number;
  const kind = level === 'hard' ? randInt(rng, 0, 2) : randInt(rng, 0, 1);
  const max = level === 'hard' ? 100 : 10;
  if (kind === 2) {
    a = randInt(rng, 2, 9);
    b = randInt(rng, 2, 9);
    [sign, word, result] = ['×', 'nhân', a * b];
  } else if (kind === 1) {
    a = randInt(rng, level === 'hard' ? 20 : 2, max);
    b = randInt(rng, 1, a - 1);
    [sign, word, result] = ['−', 'trừ', a - b];
  } else {
    a = randInt(rng, 1, max - 1);
    b = randInt(rng, 1, max - a);
    [sign, word, result] = ['+', 'cộng', a + b];
  }
  return build(
    rng,
    {
      ...base,
      title: 'Bằng mấy nhỉ?',
      prompt: `${a} ${sign} ${b} = ?`,
      say: { text: `${a} ${word} ${b} bằng mấy?`, lang: 'vi-VN' },
    },
    String(result),
    nearby(rng, result, level === 'hard' ? 5 : 3),
  );
}

function letters(rng: Rng, level: LevelId): Question {
  if (level === 'hard') {
    // Điền chữ còn thiếu
    const { word, icon } = pick(rng, VI_SPELL);
    const right = word[0];
    const wrong = shuffle(rng, VI_LETTERS.filter((l) => l.char !== right)).map((l) => l.char);
    return build(
      rng,
      {
        subject: 'letters', title: 'Thiếu chữ gì?', prompt: `${icon} _${word.slice(1)}`,
        say: { text: `${word}. Thiếu chữ gì?`, lang: 'vi-VN' },
      },
      right,
      wrong,
    );
  }
  const target = pick(rng, VI_LETTERS);
  const shown = level === 'medium' ? target.char.toLocaleLowerCase('vi') : target.char;
  // Ưu tiên các chữ dễ nhầm, ví dụ A - Ă - Â
  const similar = shuffle(rng, VI_LETTERS.filter((l) => l !== target && l.group === target.group));
  const others = shuffle(rng, VI_LETTERS.filter((l) => l.group !== target.group));
  const wrong = (level === 'easy' ? others : [...similar.slice(0, 1), ...others]).map((l) => l.char);
  return build(
    rng,
    {
      subject: 'letters', title: 'Tìm chữ', prompt: shown,
      say: { text: `Tìm chữ ${target.say}`, lang: 'vi-VN' },
    },
    target.char,
    wrong,
  );
}

function vocab(rng: Rng, level: LevelId, subject: 'english' | 'japanese', words: Word[], lang: string): Question {
  const target = pick(rng, words);
  const wrong = shuffle(rng, words.filter((w) => w.topic === target.topic && w !== target));
  const say = { text: target.text, lang };
  if (level === 'hard' && rng() < 0.5) {
    // Nhìn hình chọn từ; không đọc to vì sẽ lộ đáp án
    return build(
      rng,
      {
        subject, title: subject === 'english' ? 'Tiếng Anh là gì?' : 'Tiếng Nhật là gì?', prompt: target.icon,
        say: { text: subject === 'english' ? 'Tiếng Anh là gì?' : 'Tiếng Nhật là gì?', lang: 'vi-VN' },
      },
      target.text,
      wrong.map((w) => w.text),
    );
  }
  return build(
    rng,
    { subject, title: 'Tìm hình đúng', prompt: target.text, note: target.romaji, say },
    target.icon,
    wrong.map((w) => w.icon),
  );
}

export function makeQuestion(rng: Rng, level: LevelId, subject: Subject): Question {
  switch (subject) {
    case 'math': return math(rng, level);
    case 'letters': return letters(rng, level);
    case 'english': return vocab(rng, level, 'english', EN_WORDS, 'en-US');
    case 'japanese': return vocab(rng, level, 'japanese', JA_WORDS, 'ja-JP');
  }
}

/** Luân phiên các môn đang bật, tránh hỏi lại câu vừa hỏi */
export function questionSource(rng: Rng, level: LevelId, subjects: Subject[]): (() => Question) | null {
  if (subjects.length === 0) return null;
  const order = shuffle(rng, subjects);
  const recent: string[] = [];
  let i = 0;
  return () => {
    const subject = order[i++ % order.length];
    let q = makeQuestion(rng, level, subject);
    for (let tries = 0; tries < 8 && recent.includes(q.prompt); tries++) q = makeQuestion(rng, level, subject);
    recent.push(q.prompt);
    if (recent.length > 6) recent.shift();
    return q;
  };
}
