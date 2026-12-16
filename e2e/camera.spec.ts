// Kiểm tra toàn bộ khâu camera -> MediaPipe -> động tác bằng video giả làm webcam.
// Cần biến CAM trỏ tới thư mục có one.y4m và two.y4m (xem README); không có thì bỏ qua.
import { chromium, expect, test } from '@playwright/test';

const CAM = process.env.CAM;
const SHOTS = process.env.SHOTS;
test.skip(!CAM, 'chưa đặt biến CAM');

async function open(file: string) {
  const browser = await chromium.launch({
    channel: 'chrome',
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${CAM}/${file}`],
  });
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  const outside: string[] = [];
  const logs: string[] = [];
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && logs.push(`${m.type()}: ${m.text()}`));
  page.on('pageerror', (e) => logs.push(`pageerror: ${e}`));
  page.on('response', (r) => !/^(http:\/\/localhost|data:|blob:)/.test(r.url()) && outside.push(r.url()));
  await page.goto('http://localhost:5173/?debug=1');
  return { browser, page, outside, logs };
}

test('một bé: nhận đủ nhảy, cúi, trái, phải rồi vào game', async () => {
  const { browser, page, outside, logs } = await open('one.y4m');
  await page.getByRole('button', { name: /Vừa/ }).click();
  await page.getByRole('button', { name: 'Chơi nào!' }).click();
  await page.getByRole('button', { name: 'Sẵn sàng' }).click();
  await page.getByText(/Thử nhảy/).waitFor({ timeout: 40_000 });
  // Vào được game nghĩa là cả bốn động tác đã được nhận
  for (let i = 0; i < 4; i++) {
    await page.waitForTimeout(3000);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/cam-practice-${i}.png` });
    if (await page.locator('.hud').count()) break;
  }
  await page.locator('.hud .pip').waitFor({ timeout: 40_000 });
  await page.waitForTimeout(9000);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/cam-play.png` });
  const perf = await page.evaluate(() => {
    const g = (window as any).__game;
    return { fps: g.fps, rate: g.tracker.rate, cost: g.tracker.cost, jumps: g.tracker.players[0].jumpCount };
  });
  console.log('hiệu năng 1 bé', perf, 'ra ngoài:', outside, logs);
  expect(outside).toEqual([]);
  await browser.close();
});

test('hai bé: không lẫn động tác của nhau', async () => {
  const { browser, page, outside, logs } = await open('two.y4m');
  await page.getByRole('button', { name: 'Hai bé' }).click();
  await page.getByRole('button', { name: /Vừa/ }).click();
  await page.getByRole('button', { name: 'Chơi nào!' }).click();
  await page.getByRole('button', { name: 'Sẵn sàng' }).click();
  await page.getByText(/Thử nhảy/).waitFor({ timeout: 40_000 });
  const seen = await page.evaluate(async () => {
    const t = (window as any).__game.tracker;
    const start = t.players.map((p: any) => p.jumpCount);
    const crouch = [false, false];
    const end = performance.now() + 13_000;
    while (performance.now() < end) {
      t.players.forEach((p: any, i: number) => (crouch[i] ||= !!p.state?.crouch));
      await new Promise((r) => setTimeout(r, 30));
    }
    return { jumps: t.players.map((p: any, i: number) => p.jumpCount - start[i]), crouch, rate: t.rate, cost: t.cost };
  });
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/cam-two.png` });
  console.log('hai bé', seen, 'ra ngoài:', outside, logs);
  // Video bị lật gương: người bên trái video là Bé 2
  expect(seen.jumps[1]).toBeGreaterThanOrEqual(1);
  expect(seen.jumps[0]).toBe(0);
  expect(seen.crouch).toEqual([true, false]);
  expect(outside).toEqual([]);
  await browser.close();
});
