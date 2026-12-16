import { describe, expect, it } from 'vitest';
import { makeQuestion, questionSource, SUBJECTS } from '../src/learning/questions';
import { EN_WORDS, JA_WORDS, VI_LETTERS } from '../src/learning/words';
import { makeRng } from '../src/rng';

const LEVELS = ['easy', 'medium', 'hard'] as const;

describe('câu hỏi', () => {
  for (const { id } of SUBJECTS)
    for (const level of LEVELS)
      it(`${id}/${level}: ba đáp án khác nhau`, () => {
        for (let seed = 0; seed < 500; seed++) {
          const q = makeQuestion(makeRng(seed), level, id);
          expect(new Set(q.options).size).toBe(3);
          expect(q.options.every((o) => o !== undefined && o !== '')).toBe(true);
          expect([0, 1, 2]).toContain(q.correct);
        }
      });

  it('phép tính có đáp án đúng', () => {
    for (const level of ['medium', 'hard'] as const)
      for (let seed = 0; seed < 500; seed++) {
        const q = makeQuestion(makeRng(seed), level, 'math');
        const [, a, op, b] = q.prompt.match(/^(\d+) (.) (\d+) = \?$/)!;
        const r = op === '+' ? +a + +b : op === '−' ? +a - +b : +a * +b;
        expect(q.options[q.correct]).toBe(String(r));
        expect(r).toBeLessThanOrEqual(level === 'medium' ? 10 : 100);
      }
  });
  it('từ vựng: hình đúng khớp với từ', () => {
    for (const [subject, words] of [['english', EN_WORDS], ['japanese', JA_WORDS]] as const)
      for (let seed = 0; seed < 300; seed++) {
        const q = makeQuestion(makeRng(seed), 'easy', subject);
        expect(words.some((w) => w.text === q.prompt && w.icon === q.options[q.correct])).toBe(true);
      }
  });
  it('đủ 29 chữ cái và 40 từ', () => {
    expect(new Set(VI_LETTERS.map((l) => l.char)).size).toBe(29);
    expect(EN_WORDS).toHaveLength(40);
    expect(JA_WORDS).toHaveLength(40);
  });
  it('luân phiên các môn; tắt hết thì không hỏi', () => {
    const next = questionSource(makeRng(1), 'easy', ['math', 'japanese'])!;
    expect(new Set([next(), next()].map((q) => q.subject)).size).toBe(2);
    expect(questionSource(makeRng(1), 'easy', [])).toBeNull();
  });
});
