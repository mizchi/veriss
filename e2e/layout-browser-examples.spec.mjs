import {test, expect} from '@playwright/test';
import {execFileSync} from 'node:child_process';
import {createServer} from 'node:http';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, extname} from 'node:path';

let root, server, url;
test.beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'veriss-gallery-'));
  execFileSync(process.execPath, ['tools/rule-catalog/build-page.mjs', root]);
  const types = {'.html':'text/html; charset=utf-8', '.css':'text/css', '.mjs':'text/javascript', '.json':'application/json', '.png':'image/png'};
  server = createServer(async (req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname;
    if (!path.startsWith('/veriss/')) { res.writeHead(404).end(); return; }
    const file = join(root, path.slice(8), path.endsWith('/') ? 'index.html' : '');
    try { const data = await readFile(file); res.writeHead(200, {'Content-Type': types[extname(file)]}).end(data); }
    catch { res.writeHead(404).end(); }
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  url = 'http://127.0.0.1:' + server.address().port + '/veriss/';
});
test.afterAll(async () => {
  if (server) await new Promise(done => server.close(done));
  if (root) await rm(root, {recursive:true, force:true});
});

test('explores and deep-links a before/after pair and searches the full catalog on mobile', async ({page}) => {
  await page.setViewportSize({width: 390, height: 844});
  await page.goto(url);
  await expect(page.locator('#case-overflow')).toBeVisible();
  await page.getByRole('link', {name:'文字が読みにくい'}).click();
  await expect(page.locator('#case-contrast')).toBeVisible();
  await expect(page.locator('#case-overflow')).toBeHidden();
  await page.reload();
  await page.locator('#case-contrast summary').first().click();
  await expect(page.locator('#case-contrast').getByText('E_A11Y_CONTRAST', {exact:true})).toBeVisible();
  await expect(page.locator('#case-contrast pre').first()).toContainText('.card{color:#aaa}');
  await expect(page.locator('[data-panel] iframe')).toHaveCount(2);
  const q = page.locator('#q');
  await q.fill('E_A11Y_CONTRAST');
  await expect(page.locator('#hits')).toContainText('行が一致');
  await q.fill('no-such-rule-000');
  await expect(page.locator('#hits')).toHaveText('一致するルールがありません');
  await q.fill('');
  await expect(page.locator('.rail a:visible')).toHaveCount(13);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('replays the packed route twice and measures the footer in independent frame viewports', async ({page, browserName}) => {
  await page.setViewportSize({width: 1200, height: 900});
  await page.goto(url);
  await page.locator('.feature').click();
  const play = page.locator('#play');
  for (const width of [375, 640]) {
    if (width === 640) await page.getByLabel('640 px').check();
    await play.click();
    await expect(page.locator('#state')).toContainText('表示完了');
    const before = page.locator('[data-reserve=no]'), after = page.locator('[data-reserve=yes]');
    expect(parseFloat(await before.locator('[data-move]').innerText())).toBeCloseTo(width * .16 + 6 + (width < 600 ? 36 : 58), 1);
    await expect(after.locator('[data-move]')).toHaveText('0 px');
    if (browserName === 'chromium') {
      expect(Number(await before.locator('[data-cls]').innerText())).toBeGreaterThan(0);
      await expect(after.locator('[data-cls]')).toHaveText('0');
      await expect(before.locator('[data-budget]')).toContainText('#next-article');
      await expect(after.locator('[data-budget]')).toHaveText('合格');
    } else if (await before.locator('[data-cls]').innerText() === '未対応') {
      await expect(after.locator('[data-cls]')).toHaveText('未対応');
    }
  }
  await page.setViewportSize({width: 360, height: 780});
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
