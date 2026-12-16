import { expect, test, type Page } from '@playwright/test';

const SHOTS = process.env.SHOTS;
const shot = async (page: Page, name: string) => void (SHOTS && (await page.screenshot({ path: `${SHOTS}/${name}.png` })));

/** Ghi lại lỗi console và mọi kết nối ra ngoài máy */
function watch(page: Page) {
  const errors: string[] = [];
  const outside: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('request', (r) => !/^(http:\/\/localhost|data:|blob:)/.test(r.url()) && outside.push(r.url()));
  return { errors, outside };
}

/** Lái nhân vật bằng phím theo gợi ý của game */
const drive = (page: Page) =>
  page.evaluate(() => {
    const press = (code: string, type = 'keydown') => dispatchEvent(new KeyboardEvent(type, { code }));
    const keys = [['KeyA', 'KeyD', 'KeyW', 'KeyS'], ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']];
    const g = (window as any).__game;
    let until = [0, 0];
    setInterval(() => {
      const r = g.run;
      if (!r?.hud || r.paused || r.done) return;
      r.sim.players.forEach((p: any, i: number) => {
        const [left, right, up, down] = keys[i];
        const gate = r.sim.activeGate;
        const hint = r.sim.hintFor(p);
        const now = performance.now();
        if (now < until[i]) return;
        const want = gate ? gate.question.correct : hint === 'left' ? p.lane - 1 : hint === 'right' ? p.lane + 1 : p.lane;
        if (want !== p.lane) { press(want < p.lane ? left : right); until[i] = now + 60; }
        const row = r.sim.course.rows.find((x: any) => x.pos > p.dist);
        const close = row && row.pos - p.dist < 5;
        if (hint === 'jump' && close && p.airTime < 0) press(up);
        press(down, hint === 'crouch' ? 'keydown' : 'keyup');
      });
    }, 8);
  });

test('menu, cửa hàng, phụ huynh', async ({ page }) => {
  const log = watch(page);
  await page.goto('/?debug=1');
  await page.waitForTimeout(1500);
  await shot(page, '1-menu');
  await page.getByRole('button', { name: 'Nhân vật' }).click();
  await expect(page.getByText('Thỏ Bông')).toBeVisible();
  await shot(page, '2-shop');
  await page.getByRole('button', { name: 'Xong' }).click();
  await page.getByRole('button', { name: 'Phụ huynh' }).click();
  await page.getByLabel(/Tiếng Nhật/).uncheck();
  await shot(page, '3-parents');
  await page.reload();
  await page.getByRole('button', { name: 'Phụ huynh' }).click();
  await expect(page.getByLabel(/Tiếng Nhật/)).not.toBeChecked();
  expect(log.errors).toEqual([]);
  expect(log.outside).toEqual([]);
});

for (const players of [1, 2] as const)
  test(`chơi một màn tới đích, ${players} bé`, async ({ page }) => {
    const log = watch(page);
    await page.goto('/?debug=1&fast=3');
    await page.getByRole('button', { name: players === 1 ? 'Một bé' : 'Hai bé' }).click();
    await page.getByRole('button', { name: /Vừa/ }).click();
    if (players === 2) await page.getByRole('button', { name: /Rừng/ }).click();
    await drive(page);
    await page.getByRole('button', { name: 'Chơi bằng phím' }).click();
    await page.waitForTimeout(3500);
    await shot(page, `4-run-${players}`);
    await page.locator('.quiz:not([hidden])').waitFor();
    await page.waitForTimeout(700);
    await shot(page, `5-quiz-${players}`);
    await page.waitForFunction(() => { const s = (window as any).__game.run?.sim; return s?.progress > 0.965; }, null, { timeout: 60_000, polling: 30 });
    await shot(page, `6-finish-${players}`);
    await page.getByRole('button', { name: 'Chơi lại' }).waitFor();
    await shot(page, `7-result-${players}`);
    expect(await page.evaluate(() => (window as any).__game.save.coins)).toBeGreaterThan(0);
    await expect(page.locator('.result')).toHaveCount(players);
    expect(log.errors).toEqual([]);
    expect(log.outside).toEqual([]);
  });

test('vô tận level Khó, đứng im thì hết tim rồi về menu', async ({ page }) => {
  const log = watch(page);
  await page.goto('/?debug=1&fast=4');
  await page.getByRole('button', { name: /Khó/ }).click();
  await page.getByRole('button', { name: /Vô tận/ }).click();
  await page.getByRole('button', { name: 'Chơi bằng phím' }).click();
  await page.waitForTimeout(1200);
  await page.keyboard.press('Escape');
  await expect(page.getByText('Tạm dừng')).toBeVisible();
  await page.getByRole('button', { name: 'Chơi tiếp' }).click();
  await page.getByText('Bé đã cố gắng lắm!').waitFor({ timeout: 60_000 });
  await page.getByRole('button', { name: 'Về menu' }).click();
  await expect(page.getByRole('button', { name: 'Chơi nào!' })).toBeVisible();
  expect(log.errors).toEqual([]);
});

test('camera bị từ chối thì hiện hướng dẫn', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('x', 'NotAllowedError'));
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Chơi nào!' }).click();
  await page.getByRole('button', { name: 'Sẵn sàng' }).click();
  await expect(page.getByText('Camera đang bị chặn')).toBeVisible();
  await page.getByRole('button', { name: 'Về menu' }).click();
  await expect(page.getByRole('button', { name: 'Chơi nào!' })).toBeVisible();
});

test('trang không kết nối được ra ngoài máy', async ({ page }) => {
  await page.goto('/');
  for (const url of ['https://odml.pa.googleapis.com/v1/log', 'https://example.com'])
    expect(await page.evaluate((u) => fetch(u, { mode: 'no-cors' }).then(() => 'lọt', () => 'bị chặn'), url)).toBe('bị chặn');
});
