import {PNG} from 'pngjs';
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

test('station tuning keeps the controls still through every keyframe and respects reduced motion', async ({page}) => {
  test.slow(); // Three finite tuning animations at each width, in real time.
  for (const [width, height] of [[360, 800], [760, 760], [1280, 900]]) {
    await page.setViewportSize({width, height});
    await page.emulateMedia({reducedMotion:'no-preference'});
    await page.goto(url + 'examples/signal/');
    const status = page.locator('#status');
    await expect(status).toContainText('SILT 受信完了');
    // A scripted activation avoids the recent-input exclusion in native CLS.
    for (const band of ['tide','halo','silt']) {
      const button = page.locator('[data-station="' + band + '"]');
      await button.evaluate(el => el.click());
      const running = await page.locator('#receiver').evaluate(el => el.getAnimations({subtree:true}).map(a => a.animationName).sort());
      expect(running).toEqual(['acquire','carrier','sweep']);
      await expect(status).toContainText(band.toUpperCase() + ' 受信完了');
      await expect(button).toHaveAttribute('aria-pressed','true');
      await expect(page.locator('#drift')).toHaveText('0');
      const supported = await page.evaluate(() => PerformanceObserver.supportedEntryTypes.includes('layout-shift'));
      await expect(page.locator('#cls')).toHaveText(supported ? '0.0000' : '未対応');
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.locator('#replay').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#status')).toContainText('モーション軽減');
  expect(await page.locator('#receiver').evaluate(el => el.getAnimations({subtree:true}).length)).toBe(0);
});

test('the live meter catches a deliberately shifted control without a user-input exemption', async ({page}) => {
  await page.goto(url + 'examples/signal/');
  await expect(page.locator('#status')).toContainText('受信完了');
  await page.addStyleTag({content: '#receiver[data-channel="halo"] + .console {position:relative;top:24px}'});
  await page.locator('[data-station="halo"]').evaluate(el => el.click());
  await expect(page.locator('#status')).toContainText('操作部の変位を検出');
  expect(Number(await page.locator('#drift').textContent())).toBeGreaterThanOrEqual(24);
  if (await page.evaluate(() => PerformanceObserver.supportedEntryTypes.includes('layout-shift'))) {
    await expect(page.locator('#status')).toContainText('CLS 予算超過');
    expect(Number(await page.locator('#cls').textContent())).toBeGreaterThan(0);
  }
});

test('Signal Atlas seeks the six editor studies without moving the controls',async ({page},testInfo) => {
  test.slow();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  const results = [];
  for (const width of [360,768,1280]) {
    await page.setViewportSize({width,height:900});
    await page.goto(url+'examples/signal/patterns/');
    await expect(page.locator('#state')).toHaveText('停止中');
    for (const id of ['type','contour','layout','scroll','instances','object']) {
      await page.locator('[data-choice="'+id+'"]').evaluate(b=>b.click());
      await expect(page.locator('#state')).toHaveText('再生中');
      await expect(page.locator('#state')).toHaveText('停止中');
      const frames = await page.evaluate(async (id) => {
        const seek = document.querySelector('#seek');
        const targets = {type:'.sheet:nth-child(2) .strip',contour:'.terrain',layout:'.tile-a',scroll:'.nearband'};
        const samples=[];
        for (const ms of [0,700,1400,700]) {
          seek.value = ms; seek.dispatchEvent(new Event('input',{bubbles:true}));
          await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
          if (targets[id]) samples.push(getComputedStyle(document.querySelector(targets[id])).transform);
          else {
            const canvas=document.querySelector((id==='instances'?'.array':'.object')+' canvas');
            samples.push(canvas.toDataURL());
          }
        }
        return {repeatable:samples[1] === samples[3], distinct:new Set(samples).size, cls: document.querySelector('#cls').textContent, drift:document.querySelector('#drift').textContent,
          supported:PerformanceObserver.supportedEntryTypes.includes('layout-shift'), tracks:document.querySelector('#scope').getAnimations({subtree:true}).length};
      },id);
      expect(frames.distinct).toBe(3);
      expect(frames.repeatable).toBe(true);
      expect(frames.tracks).toBe(({type:3,contour:8,layout:2,scroll:2,instances:0,object:0})[id]);
      expect(frames.drift).toBe('0');
      expect(frames.cls).toBe(frames.supported?'0.0000':'未対応');
      results.push({width,id,...frames});
    }
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  expect(errors).toEqual([]);
  await testInfo.attach('motion-samples',{body:JSON.stringify(results),contentType:'application/json'});
});

test('Signal Atlas checks stagger offsets, native scrolling, interrupted playback and reduced motion',async ({page}) => {
  await page.goto(url+'examples/signal/patterns/#type');
  const delays = await page.locator('.strip').evaluateAll(nodes=>nodes.map(n=>n.getAnimations()[0].effect.getTiming().delay));
  expect(delays).toEqual([0,170,340]);
  await page.locator('#seek').evaluate(s=>{s.value=170;s.dispatchEvent(new Event('input'));});
  const opacity = await page.locator('.strip').evaluateAll(nodes=>nodes.map(n=>Number(getComputedStyle(n).opacity)));
  expect(opacity[0]).toBeGreaterThan(opacity[1]);expect(opacity[1]).toBeCloseTo(opacity[2],4);
  await page.locator('[data-choice=layout]').evaluate(b=>b.click());
  // At 78% the card passes its destination, then settles at exactly one reserved slot.
  for (const [ms, distance] of [[938, 1.08], [1400, 1]]) {
    const offset = await page.evaluate(ms => {
      const slider = document.querySelector('#seek');
      slider.value = ms;
      slider.dispatchEvent(new Event('input'));
      const tile = getComputedStyle(document.querySelector('.tile-a'));
      return new DOMMatrix(tile.transform).m41 / parseFloat(tile.width);
    }, ms);
    expect(offset).toBeCloseTo(distance, 3);
  }
  await page.locator('[data-choice=scroll]').evaluate(b=>b.click());
  await page.getByRole('button',{name:'停止',exact:true}).click();
  const port = page.locator('.scroll-port');
  for (const fraction of [.75,.25]) {
    await port.evaluate((e,f)=>{e.scrollTop=f*(e.scrollHeight-e.clientHeight)},fraction);
    await expect.poll(async()=>Math.abs(Number(await page.locator('#seek').inputValue())-1400*fraction)).toBeLessThan(4);
  }
  await page.emulateMedia({reducedMotion:'reduce'});
  await expect(page.locator('#play')).toBeDisabled();
  await expect(page.locator('#scope')).toHaveAttribute('data-mode','scroll');
  expect(await page.locator('#scope').evaluate(e=>e.getAnimations({subtree:true}).length)).toBe(0);
  await page.locator('[data-choice=instances]').click();
  await expect(page.locator('#state')).toContainText('静止表示');
  await expect(page.locator('#coverage')).toHaveText('描画を実測');
});

test('Signal Atlas keeps the peak of a transient shift after the control returns',async ({page}) => {
  await page.goto(url+'examples/signal/patterns/#type');
  await page.locator('[data-choice=contour]').evaluate(b=>b.click());
  await page.locator('.transport').evaluate(async e=>{
    e.style.position='relative';e.style.top='24px';
    for(let n=0;n<5;n++) await new Promise(requestAnimationFrame);
    e.style.top='';
  });
  await expect(page.locator('#state')).toContainText('変位を検出');
  expect(Number(await page.locator('#drift').textContent())).toBeGreaterThanOrEqual(24);
  if(await page.evaluate(()=>PerformanceObserver.supportedEntryTypes.includes('layout-shift')))
    await expect(page.locator('#state')).toContainText('CLS 予算超過');
});

// Raster invalidation can change edge antialiasing on a previously occupied tile.
function changedPixelFraction(a, b) {
  expect([b.width, b.height]).toEqual([a.width, a.height]);
  let changed = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    const delta = Math.abs(a.data[i] - b.data[i]) +
      Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]);
    if (delta > 60) changed++;
  }
  return changed / (a.width * a.height);
}

for (const id of ['iris', 'waveform', 'route', 'dial']) {
  test('Signal Atlas renders and reverses the ' + id + ' instrument', async ({page}) => {
    test.slow();
    let finalFrame;
    for (const width of [360, 768, 1280]) {
      await page.setViewportSize({width, height: 900});
      await page.goto(url + 'examples/signal/patterns/#' + id);
      const scope = page.locator('#scope');
      await expect(scope).toHaveAttribute('data-mode', id);
      await expect(page.locator('#coverage')).toHaveText(id === 'dial' ? 'CSS + 実測' : '描画を実測');
      await page.locator('#play').evaluate(button => button.click());
      await expect(page.locator('#state')).toHaveText('再生中');
      await expect(page.locator('#state')).toHaveText('停止中');
      const frames = [];
      for (const ms of [0, 700, 1400, 700]) {
        await page.locator('#seek').evaluate((slider, ms) => {
          slider.value = ms;
          slider.dispatchEvent(new Event('input'));
        }, ms);
        frames.push(PNG.sync.read(await page.locator('.plot').screenshot()));
      }
      for (const [a, b] of [[0, 1], [1, 2], [0, 2]]) {
        expect(changedPixelFraction(frames[a], frames[b])).toBeGreaterThan(0.001);
      }
      expect(changedPixelFraction(frames[1], frames[3])).toBeLessThan(0.0005);
      finalFrame = frames[2];
      await expect(page.locator('#state')).toHaveText('停止中');
      await expect(page.locator('#drift')).toHaveText('0');
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
    await page.emulateMedia({reducedMotion:'reduce'});
    await expect(page.locator('#play')).toBeDisabled();
    await expect(page.locator('#seek')).toBeDisabled();
    await expect(page.locator('#state')).toContainText('静止表示');
    expect(await page.locator('.plot').evaluate(p => p.getAnimations({subtree:true}).length)).toBe(0);
    const still = PNG.sync.read(await page.locator('.plot').screenshot());
    expect(changedPixelFraction(still, finalFrame)).toBeLessThan(0.0005);
  });
}


test('Signal Atlas instruments follow the clip, stroke, tangent and detent positions', async ({page}) => {
  for (const id of ['iris', 'waveform', 'route', 'dial']) {
    await page.goto(url + 'examples/signal/patterns/#' + id);
    const samples = await page.evaluate(id => {
      const slider = document.querySelector('#seek');
      return [0, 174, 175, 700, 1399, 1400, 175, 349, 350, 524, 525, 699, 874, 875, 1049, 1050, 1224, 1225].map(ms => {
        slider.value = ms;
        slider.dispatchEvent(new Event('input'));
        if (id === 'iris') return parseFloat(getComputedStyle(document.querySelector('.day-land')).clipPath.slice(7));
        if (id === 'waveform') return parseFloat(getComputedStyle(document.querySelector('.pulse-ink')).strokeDashoffset);
        if (id === 'dial') {
          const matrix = new DOMMatrix(getComputedStyle(document.querySelector('.dial-pointer')).transform);
          return Math.atan2(matrix.b, matrix.a) * 180 / Math.PI;
        }
        const path = document.querySelector('.flight-path');
        const length = path.getTotalLength();
        const at = ms / 1400 * length;
        const point = path.getPointAtLength(at);
        const next = path.getPointAtLength(Math.min(at + 1, length));
        const prev = path.getPointAtLength(Math.max(at - 1, 0));
        const {a, b, e, f} = document.querySelector('.aircraft').transform.baseVal.consolidate().matrix;
        const angle = Math.atan2(next.y - prev.y, next.x - prev.x);
        return {distance: Math.hypot(e - point.x, f - point.y), alignment: a * Math.cos(angle) + b * Math.sin(angle)};
      });
    }, id);
    expect(samples[2]).toEqual(samples[6]);
    if (id === 'route') {
      for (const sample of samples) {
        expect(sample.distance).toBeLessThan(0.01);
        expect(sample.alignment).toBeGreaterThan(0.999);
      }
    } else {
      const times = [0, 174, 175, 700, 1399, 1400, 175, 349, 350, 524, 525, 699, 874, 875, 1049, 1050, 1224, 1225];
      times.forEach((ms, i) => {
        const expected = id === 'iris' ? 4 + ms / 20 : id === 'waveform' ? 100 - ms / 14 : -120 + 30 * Math.floor(ms / 175);
        expect(samples[i]).toBeCloseTo(expected, 3);
      });
    }
  }
});

test('Signal Atlas seeded switches and seeks keep the responsive breakpoint stable', async ({page}) => {
  for (const width of [320, 699, 700, 701, 1920]) {
    await page.setViewportSize({width, height: 900});
    await page.goto(url + 'examples/signal/patterns/#iris');
    await expect(page.locator('#state')).toHaveText('停止中');
    const result = await page.evaluate(async width => {
      let seed = 20261202 + width;
      function randomInt(n) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return Math.floor(seed / 0x100000000 * n);
      }
      const supported = PerformanceObserver.supportedEntryTypes.includes('layout-shift');
      let rawShift = 0, peak = 0;
      function collect(entries) {
        for (const entry of entries) if (!entry.hadRecentInput) rawShift += entry.value;
      }
      const observer = supported ? new PerformanceObserver(list => collect(list.getEntries())) : null;
      observer?.observe({type:'layout-shift', buffered:true});
      const frame = () => new Promise(done => requestAnimationFrame(done));
      const choices = ['iris', 'waveform', 'route', 'dial'];
      const slider = document.querySelector('#seek');
      for (let i = 0; i < 16; i++) {
        const id = choices[i < 4 ? i : randomInt(4)];
        document.querySelector('[data-choice="' + id + '"]').click();
        for (let j = 0; j < 3; j++) {
          slider.value = randomInt(1401);
          slider.dispatchEvent(new Event('input'));
          await frame(); await frame();
          peak = Math.max(peak, Number(document.querySelector('#drift').textContent));
        }
      }
      if (observer) { collect(observer.takeRecords()); observer.disconnect(); }
      return {rawShift: supported ? rawShift : null, peak, overflow:document.documentElement.scrollWidth - width};
    }, width);
    if (result.rawShift !== null) expect(result.rawShift).toBe(0);
    expect(result.peak).toBe(0);
    expect(result.overflow).toBe(0);
  }
});

test('Signal Atlas text contrasts with its painted light and dark surfaces', async ({page}, testInfo) => {
  const {contrastRatio, parseColor, luminance} = await import('../packages/veriss/src/color/index.mjs');
  const measurements = [];
  for (const width of [375, 1100]) {
    await page.setViewportSize({width, height: 880});
    for (const scheme of ['light', 'dark']) {
      await page.emulateMedia({colorScheme:scheme});
      await page.goto(url + 'examples/signal/patterns/');
      await expect(page.locator('#state')).toHaveText('停止中');
      // The reported preview painted body black while the text kept its authored colors.
      // Test that host background as well as the standalone page in both OS themes.
      for (const embedded of [false, true]) {
        if (embedded) await page.addStyleTag({content:'body { background: #0e0e0e; }'});
        await page.evaluate(() => { document.querySelector('details').open = true; });
        const choice = page.locator('[data-choice="dial"]');
        await choice.evaluate(button => button.click());
        await page.locator('#seek').evaluate(input => { input.value = 700; input.dispatchEvent(new Event('input')); });
        await choice.hover();
        await page.keyboard.press('Tab');
        const samples = await page.evaluate(() => {
          window.scrollTo(0, 0);
          const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
          const rows = [];
          let node;
          while ((node = walker.nextNode())) {
            const el = node.parentElement;
            if (!node.textContent.trim() || el.closest('[aria-hidden="true"], script, style, noscript')) continue;
            const style = getComputedStyle(el);
            if (style.visibility !== 'visible') continue;
            const range = document.createRange();
            range.selectNodeContents(node);
            const rect = [...range.getClientRects()].find(r => r.width >= 1 && r.height >= 1);
            if (!rect) continue;
            rows.push({label:node.textContent.trim(), color:style.color,
              x:Math.floor(rect.left + scrollX + rect.width / 2), y:Math.floor(rect.top + scrollY + rect.height / 2)});
          }
          return rows;
        });
        // Read the real background behind each text run without measuring antialiased glyph edges.
        const png = PNG.sync.read(await page.screenshot({fullPage:true,scale:'css',
          style:'body, body * { -webkit-text-fill-color: transparent !important; text-shadow: none !important; }'}));
        const ratios = [];
        for (const row of samples) {
          const i = 4 * (row.y * png.width + row.x);
          const bg = {r:png.data[i], g:png.data[i+1], b:png.data[i+2]};
          const ratio = contrastRatio(parseColor(row.color), bg);
          const label = scheme + '/' + width + '/embedded=' + embedded + ' ' + row.label;
          expect(ratio, label).toBeGreaterThanOrEqual(4.5);
          if (row.label === 'Signal Atlas') expect(luminance(bg) < 0.18, label).toBe(scheme === 'dark');
          ratios.push({label:row.label, ratio});
        }
        expect(samples.map(row => row.label)).toEqual(expect.arrayContaining(['Signal Atlas', '文字のスタガー', '段階式ダイヤル', 'ページ CLS', '検査条件と移植元']));
        measurements.push({width, scheme, embedded, ratios});
      }
    }
  }
  await testInfo.attach('text-contrast', {body:JSON.stringify(measurements), contentType:'application/json'});
});

test('Signal Atlas keyboard focus stays visible on selected and idle controls in both themes', async ({page}) => {
  const {contrastRatio} = await import('../packages/veriss/src/color/index.mjs');
  await page.setViewportSize({width: 375, height: 900});
  await page.goto(url + 'examples/signal/patterns/');
  await page.keyboard.press('Tab');
  for (const scheme of ['light', 'dark']) {
    await page.emulateMedia({colorScheme:scheme});
    for (const selector of ['nav [aria-pressed=true]', 'nav [aria-pressed=false]', '#play']) {
      const control = page.locator(selector).first();
      await control.focus();
      const rect = await control.evaluate(el => {
        const r = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        return {x:r.x+scrollX+r.width/2, y:r.y+scrollY, offset:parseFloat(style.outlineOffset),
          width:parseFloat(style.outlineWidth), focused:el.matches(':focus-visible')};
      });
      expect(rect.focused).toBe(true);
      expect(rect.width).toBeGreaterThanOrEqual(2);
      const png = PNG.sync.read(await page.screenshot({fullPage:true,scale:'css'}));
      const pixel = y => {
        const i = 4 * (Math.floor(y) * png.width + Math.floor(rect.x));
        return {r:png.data[i], g:png.data[i+1], b:png.data[i+2]};
      };
      const ring = pixel(rect.y - rect.offset - rect.width / 2);
      const adjacent = pixel(rect.offset < 0 ? rect.y - rect.offset + 2 : rect.y - rect.offset - rect.width - 1);
      expect(contrastRatio(ring, adjacent), scheme + ' ' + selector).toBeGreaterThanOrEqual(3);
    }
  }
});

test('modal preview reproduces the position and closed-state warnings in native dialogs', async ({page}) => {
  for (const width of [390, 1100]) {
    await page.setViewportSize({width, height: 850});
    await page.goto(url);
    await page.getByRole('link', {name: 'モーダルの表示を比べる'}).click();
    const position = page.locator('#position');
    const closed = page.locator('#closed');
    const dialogs = section => ['修正前', '修正後'].map(side =>
      section.frameLocator('iframe[title$="' + side + '"]').locator('dialog'));
    const [misplaced, centred] = dialogs(position);
    const [lingering, hidden] = dialogs(closed);
    await position.getByRole('button', {name: '両方を開く'}).click();
    await expect(misplaced).toBeVisible();
    await expect(centred).toBeVisible();
    const bounds = dialog => dialog.evaluate(el => {
      const {x, y, width, height} = el.getBoundingClientRect();
      return {x, y, dx: x + width / 2 - innerWidth / 2, dy: y + height / 2 - innerHeight / 2};
    });
    expect(await bounds(misplaced)).toMatchObject({x: 0, y: 0});
    const {dx, dy} = await bounds(centred);
    expect(Math.abs(dx)).toBeLessThanOrEqual(1);
    expect(Math.abs(dy)).toBeLessThanOrEqual(1);
    await position.getByRole('button', {name: '両方を閉じる'}).click();
    await expect(misplaced).toBeHidden();
    await expect(centred).toBeHidden();
    for (let i = 0; i < 2; i++) {
      await closed.getByRole('button', {name: '両方を開く'}).click();
      for (const dialog of [lingering, hidden]) expect(await dialog.evaluate(el => el.matches(':modal'))).toBe(true);
      await closed.getByRole('button', {name: '両方を閉じる'}).click();
      await expect(lingering).not.toHaveAttribute('open', '');
      await expect(lingering).toBeVisible();
      await expect(hidden).toBeHidden();
      await expect(closed.getByRole('status').first()).toHaveText('閉じているのに表示');
    }
    await position.getByRole('button', {name: '両方を開く'}).click();
    await centred.locator('button').focus();
    await page.keyboard.press('Escape');
    await expect(centred).toBeHidden();
    await expect(position.getByRole('status').last()).toHaveText('閉じている・非表示');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});

test('layout diff reproduces the exact change range and both repairs from the Pages report', async ({page}, testInfo) => {
  test.slow();
  await page.setViewportSize({width:390,height:850});
  await page.goto(url + 'examples/diff/?variant=head&width=390');
  const result = page.locator('#comparison');
  const frame = index => page.locator('.stage iframe').nth(index).contentFrame();
  const rect = index => frame(index).locator('#save').evaluate(el => {
    const button = el.getBoundingClientRect(), toolbar = el.parentElement.getBoundingClientRect();
    return {x:button.x,y:button.y,overflow:Math.max(0,button.right-toolbar.right)};
  });
  await expect(result).toContainText('390px での保存ボタンの矩形：一致');
  expect(await rect(0)).toEqual(await rect(1));
  await page.locator('#witness').click();
  await expect(page).toHaveURL(/width=400/);
  await expect(result).toContainText('矩形：差あり');
  expect(await rect(0)).toEqual({x:12,y:52,overflow:0});
  expect(await rect(1)).toEqual({x:212,y:0,overflow:8});
  for (const [i, side] of ['base','head'].entries()) {
    const body = await page.locator('.stage iframe').nth(i).screenshot();
    await testInfo.attach('400px-'+side,{body,contentType:'image/png'});
  }
  await page.reload();
  await expect(page.locator('#value')).toHaveText('400 px');
  for (const [width, changed, overflow] of [[399,false,0],[407,true,1],[408,false,0],[430,false,0]]) {
    await page.locator('#width').fill(String(width));
    await expect(result).toContainText('矩形：' + (changed ? '差あり' : '一致'));
    const [base,head] = await Promise.all([rect(0),rect(1)]);
    expect(head.overflow).toBe(overflow);
    expect(head.x !== base.x || head.y !== base.y).toBe(changed);
  }
  await page.locator('#variant').selectOption('gap-8');
  await expect(result).toContainText('矩形：差あり');
  await expect(result).toContainText('配置検査：収まる');
  await expect.poll(() => rect(1)).toEqual({x:204,y:0,overflow:0});
  await page.locator('#variant').selectOption('breakpoint-408');
  await expect(result).toContainText('矩形：一致');
  await expect(page.locator('#witness')).toBeDisabled();
  await expect.poll(() => rect(1)).toEqual(await rect(0));
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('Prism Press switches all plates and inks, stores proofs and samples stable controls', async ({page}) => {
  test.slow();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  for (const width of [320, 760, 1280]) {
    await page.setViewportSize({width, height: 900});
    await page.goto(url + 'examples/press/');
    await page.emulateMedia({reducedMotion: 'no-preference'});
    const names = await page.locator('[data-plate="orbit"]').evaluate(async el => {
      el.click();
      await Promise.resolve();
      return document.querySelector('.impression').getAnimations({subtree:true}).map(a => a.animationName).sort();
    });
    expect(names).toEqual(['pass', 'screen']);
    const snapshots = new Set();
    const destinations = {orbit: '灯台', fold: '劇場', echo: '天文台'};
    for (const plate of ['orbit', 'fold', 'echo']) {
      await page.locator('[data-plate="' + plate + '"]').evaluate(el => el.click());
      await expect(page.locator('.sign[aria-pressed=true] .terminus')).toHaveText(destinations[plate]);
      await expect(page.locator('.stops li').last()).toContainText(destinations[plate]);
      for (const ink of ['cobalt', 'plum', 'pine']) {
        const select = page.locator('[data-ink="' + ink + '"]');
        await select.evaluate(el => el.click());
        await expect(select).toHaveAttribute('aria-pressed', 'true');
        await expect(page.locator('[data-drift]')).toHaveText('0 px');
        snapshots.add(await page.locator('canvas').evaluate(canvas => {
          const bytes = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
          let hash = 0;
          for (let i = 0; i < bytes.length; i += 64) hash = (hash * 31 + bytes[i]) | 0;
          return hash;
        }));
      }
    }
    expect(snapshots.size).toBe(9);
    for (const frame of ['.easel', '.impression']) {
      expect(await page.locator(frame).evaluate(node => node.scrollWidth - node.clientWidth)).toBe(0);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const cls = await page.evaluate(() => PerformanceObserver.supportedEntryTypes.includes('layout-shift'));
    await expect(page.locator('[data-cls]')).toHaveText(cls ? '0.0000' : '未対応');
  }
  const print = page.locator('[data-anchor="print"]');
  async function checkLabel() {
    const box = await print.evaluate(el => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return {width: range.getBoundingClientRect().width, lines: range.getClientRects().length, height: el.getBoundingClientRect().height};
    });
    expect(box.width).toBeLessThanOrEqual(184);
    expect(box.lines).toBe(1);
    expect(box.height).toBe(52);
  }
  await checkLabel();
  await print.click();
  await expect(print).toBeDisabled();
  await checkLabel();
  await expect(page.locator('[data-drift]')).toHaveText('0 px');
  await page.reload();
  const proof = page.getByRole('button', {name: '丘陵便・Pine の見本を開く'});
  await proof.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-plate="echo"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-ink="pine"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(print).toBeDisabled();
  await expect(page.locator('[data-drift]')).toHaveText('0 px');
  expect(errors).toEqual([]);
});

test('Prism Press detects a moving control and honors reduced motion', async ({page}) => {
  await page.emulateMedia({reducedMotion: 'reduce'});
  await page.goto(url + 'examples/press/');
  await page.addStyleTag({content: '.plate[data-plate="fold"][aria-pressed="true"]{transform:translateX(12px)}'});
  await page.locator('[data-plate="fold"]').click();
  await expect(page.locator('[data-drift]')).toHaveText('12 px');
  expect(await page.locator('.impression').evaluate(el => el.getAnimations({subtree:true}).length)).toBe(0);
  await expect(page.locator('.fx')).toBeHidden();
  await page.locator('.inspection-scope summary').click();
  await expect(page.locator('[data-drift-target]')).toHaveText('fold');
  await page.getByRole('button', {name: /反例を試す/}).click();
  await expect(page.locator('[data-drift]')).toHaveText('12 px');
  await expect(page.locator('[data-drift-target]')).toHaveText('print');
  await page.getByRole('button', {name: /元に戻す/}).click();
  await expect(page.locator('[data-drift]')).toHaveText('12 px');
});

test('Prism Press identifies native CLS sources for a delayed print-command shift', async ({page}) => {
  await page.setViewportSize({width: 1280, height: 900});
  await page.goto(url + 'examples/press/');
  const supported = await page.evaluate(() => PerformanceObserver.supportedEntryTypes.includes('layout-shift'));
  await page.locator('.inspection-scope').evaluate(el => { el.open = true; });
  await page.locator('.experiment').evaluate(el => el.click());
  await expect(page.locator('[data-drift]')).toHaveText('12 px');
  if (supported) {
    await expect(page.locator('[data-shift-source]')).toContainText('#print-command');
    expect(Number(await page.locator('[data-cls]').textContent())).toBeGreaterThan(0);
  } else {
    await expect(page.locator('[data-cls]')).toHaveText('未対応');
    await expect(page.locator('[data-shift-source]')).toHaveCount(0);
  }
});

test('Prism Press prints the selected delivery itinerary and outlines measured displacement', async ({page}) => {
  await page.emulateMedia({reducedMotion: 'reduce'});
  await page.goto(url + 'examples/press/');
  const map = page.getByRole('figure', {name: '配達経路票'});
  await expect(map).toBeVisible();
  await page.locator('[data-plate=fold]').click();
  await expect(map.getByRole('heading')).toHaveText('劇場へ台本を届ける');
  await expect(map.getByRole('listitem')).toHaveText([/印刷所.*22:10/, /中央広場.*22:15/, /劇場.*22:24/]);
  const print = page.locator('[data-anchor=print]');
  const experiment = page.getByRole('button', {name: /反例を試す/});
  // Clicking the experiment may scroll the page between the two samples.
  const documentBox = locator => locator.evaluate(node => {
    const {left, top, width, height} = node.getBoundingClientRect();
    return {x: left + scrollX, y: top + scrollY, width, height};
  });
  const before = await documentBox(print);
  await experiment.click();
  await expect(page.locator('[data-drift]')).toHaveText('12 px');
  const after = await documentBox(print);
  expect(after.x - before.x).toBe(12);
  expect(await documentBox(page.locator('[data-outline=before]'))).toEqual(before);
  expect(await documentBox(page.locator('[data-outline=after]'))).toEqual(after);
  await page.setViewportSize({width: 320, height: 820});
  await expect(page.locator('[data-outline]')).toHaveCount(0);
  await expect(page.locator('[data-drift]')).toHaveText('未計測');
  await page.getByRole('button', {name: /元に戻す/}).click();
  await expect(page.locator('[data-drift]')).toHaveText('12 px');
  await page.locator('[data-ink=plum]').click();
  await expect(page.locator('[data-drift]')).toHaveText('0 px');
  await expect(page.locator('[data-outline]')).toHaveCount(0);
  await print.click();
  await expect(page.getByRole('button', {name: '劇場便・Plum の見本を開く'})).toBeEnabled();
  await expect(page.locator('[data-drift]')).toHaveText('0 px');
});

test('Prism Press destination signs and time punches drive the map and saved tickets', async ({page}) => {
  await page.setViewportSize({width: 390, height: 844});
  await page.emulateMedia({reducedMotion: 'reduce'});
  await page.goto(url + 'examples/press/');
  const map = page.getByRole('figure', {name: '配達経路票'});
  await map.getByRole('button', {name: '劇場便を選ぶ'}).click();
  const midpoint = map.getByRole('button', {name: /22:15.*中央広場/});
  await midpoint.focus();
  await page.keyboard.press('Enter');
  await expect(midpoint).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-dispatch-status]')).toContainText('中央広場');
  await expect(page.locator('[data-courier]')).toHaveAttribute('data-vertex', '3');
  await expect(page.locator('[data-punch][data-visited=true]')).toHaveCount(2);
  await expect(page.locator('[data-drift]')).toHaveText('0 px');
  await map.getByRole('button', {name: /22:24.*劇場/}).click();
  await expect(page.locator('[data-dispatch-status]')).toContainText('配達済');
  await page.locator('[data-anchor=print]').click();
  await page.reload();
  await page.getByRole('button', {name: /劇場便・Cobalt の見本を開く/}).click();
  await expect(page.locator('[data-courier]')).toHaveAttribute('data-vertex', '8');
  await expect(page.locator('[data-punch][data-visited=true]')).toHaveCount(3);
  await expect(page.locator('[data-anchor=print]')).toBeDisabled();
  await map.getByRole('button', {name: '港湾便を選ぶ'}).click();
  await expect(page.locator('[data-courier]')).toHaveAttribute('data-vertex', '0');
});

test('Prism Press interrupts a trip, restores a legacy ink and finishes on the new route', async ({page}) => {
  await page.addInitScript(() => localStorage.setItem('veriss.prism-press.proofs.v1', '{"fold":"plum"}'));
  await page.emulateMedia({reducedMotion: 'no-preference'});
  await page.goto(url + 'examples/press/');
  await page.getByRole('button', {name: '劇場便・Plum の見本を開く'}).click();
  await expect(page.locator('.clock')).toHaveText('22:10');
  await page.locator('[data-punch="2"]').evaluate(el => el.click());
  await expect(page.locator('.stamp')).toHaveText('配達中');
  await page.locator('[data-punch="1"]').evaluate(el => el.click());
  await expect(page.locator('[data-drift]')).toHaveText('0 px');
  await expect(page.locator('.clock')).toHaveText('22:15');
  await expect(page.locator('[data-courier]')).toHaveAttribute('data-vertex', '3');
  await page.locator('[data-punch="2"]').evaluate(el => el.click());
  await page.locator('[data-plate=echo]').evaluate(el => el.click());
  await expect(page.locator('[data-drift]')).toHaveText('0 px');
  await expect(page.locator('[data-courier]')).toHaveAttribute('data-vertex', '0');
  await expect(page.locator('.clock')).toHaveText('22:10');
});

test('Prism Press map postmarks deliver each route and stay in sync with the paper punches', async ({page}) => {
  await page.emulateMedia({reducedMotion: 'reduce'});
  await page.goto(url + 'examples/press/');
  const marks = page.getByRole('group', {name: '地図の消印'});
  const ticket = page.getByRole('list').getByRole('button');
  for (const width of [320, 1280]) {
    await page.setViewportSize({width, height: 900});
    for (const [route, via, end, time] of [
      ['港湾便', '水門', '灯台', '22:28'], ['劇場便', '中央広場', '劇場', '22:24'], ['丘陵便', '東橋', '天文台', '22:31'],
    ]) {
      await page.getByRole('button', {name: route + 'を選ぶ'}).click();
      await expect(marks.getByRole('button')).toHaveCount(2);
      const waypoint = marks.getByRole('button', {name: via + 'の消印を押す'});
      const destination = marks.getByRole('button', {name: end + 'の到着印を押す'});
      await expect(waypoint).toHaveAttribute('data-next', 'true');
      await waypoint.click();
      await expect(destination).toHaveAttribute('data-next', 'true');
      await expect(ticket.nth(1)).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('[data-dispatch-status]')).toHaveText(via + ' · 通過済');
      await destination.click();
      await expect(page.locator('.clock')).toHaveText(time);
      await expect(page.locator('[data-dispatch-status]')).toHaveText(end + ' · 配達済');
      await expect(page.locator('[data-drift]')).toHaveText('0 px');
      await ticket.first().click();
      await expect(destination).toHaveAttribute('aria-pressed', 'false');
      await waypoint.focus();
      await page.keyboard.press('Space');
      await expect(waypoint).toHaveAttribute('aria-pressed', 'true');
      await expect(ticket.nth(1)).toHaveAttribute('aria-pressed', 'true');
    }
  }
  const supportsCLS = await page.evaluate(() => PerformanceObserver.supportedEntryTypes.includes('layout-shift'));
  await expect(page.locator('[data-cls]')).toHaveText(supportsCLS ? '0.0000' : '未対応');
});

test('Prism Press reroutes the second parcel around a closed bridge and recalls that choice', async ({page}) => {
  await page.setViewportSize({width: 320, height: 900});
  await page.emulateMedia({reducedMotion: 'reduce'});
  await page.goto(url + 'examples/press/');
  await page.getByRole('button', {name: '劇場便を選ぶ'}).click();
  await page.getByRole('button', {name: /追便を積む/}).click();
  const desk = page.getByRole('group', {name: '分岐器'});
  await expect(desk.getByRole('button', {name: /可動橋/})).toContainText('22:36');
  await expect(desk.getByRole('button', {name: /高架迂回/})).toContainText('22:31');
  await page.getByRole('button', {name: '劇場の到着印を押す'}).click();
  await expect(page.locator('[data-manifest]')).toContainText('5分遅着');
  const map = page.getByRole('group', {name: '経路の分岐'});
  const bypass = map.getByRole('button', {name: '高架迂回の道を選ぶ'});
  // Click an actual street segment, then repeat the change from the keyboard.
  await map.scrollIntoViewIfNeeded();
  const hit = await bypass.locator('.road-hit').evaluate(line => {
    const a = line.points.getItem(1), b = line.points.getItem(2);
    const point = new DOMPoint((a.x + b.x) / 2, (a.y + b.y) / 2).matrixTransform(line.getScreenCTM());
    return {x: point.x, y: point.y};
  });
  await page.mouse.click(hit.x, hit.y);
  await expect(bypass).toHaveAttribute('aria-pressed', 'true');
  await desk.getByRole('button', {name: /可動橋/}).click();
  await bypass.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.clock')).toHaveText('22:31');
  await expect(page.locator('[data-manifest]')).toContainText('締切ちょうど');
  await expect(page.locator('[data-manifest]')).toContainText('2通');
  await expect(page.locator('[data-drift]')).toHaveText('0 px');
  await page.locator('[data-anchor=print]').click();
  await page.reload();
  await page.getByRole('button', {name: '劇場便・Cobalt の見本を開く'}).click();
  await expect(bypass).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-manifest]')).toContainText('締切ちょうど');
  await expect(page.getByRole('button', {name: /追便を積む/})).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-anchor=print]')).toBeDisabled();
  expect(await page.locator('.easel').evaluate(node => node.scrollWidth - node.clientWidth)).toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('Prism Press holds at a closed crossing and cancels the old trip when switched in flight', async ({page}) => {
  await page.setViewportSize({width: 1280, height: 920});
  await page.clock.install({time: new Date('2030-01-01T00:00:00Z')});
  await page.clock.pauseAt(new Date('2030-01-01T00:01:00Z'));
  await page.goto(url + 'examples/press/');
  await page.getByRole('button', {name: '劇場便を選ぶ'}).evaluate(el => el.click());
  await page.getByRole('button', {name: /追便を積む/}).evaluate(el => el.click());
  await page.getByRole('button', {name: '劇場の到着印を押す'}).evaluate(el => el.click());
  await page.clock.runFor(800);
  await expect(page.locator('[data-dispatch-status]')).toHaveText('中央広場 · 積込中');
  await expect(page.locator('[data-manifest]')).toContainText('1/2通');
  await page.clock.runFor(1000);
  await expect(page.locator('[data-dispatch-status]')).toHaveText('可動橋 · 開橋待ち');
  await expect(page.locator('.stamp')).toHaveText('開橋待ち');
  const courier = page.locator('[data-courier]');
  const before = await courier.getAttribute('data-vertex');
  const clock = await page.locator('.clock').innerText();
  await page.clock.runFor(230);
  await expect(courier).toHaveAttribute('data-vertex', before);
  await expect(page.locator('.clock')).not.toHaveText(clock);
  await page.getByRole('group', {name:'分岐器'}).getByRole('button', {name:/高架迂回/}).evaluate(el => el.click());
  await page.clock.runFor(4300);
  await expect(page.locator('.clock')).toHaveText('22:31');
  await expect(page.locator('[data-manifest]')).toContainText('締切ちょうど');
  await expect(page.locator('[data-drift]')).toHaveText('0 px');
  const cls = await page.evaluate(() => PerformanceObserver.supportedEntryTypes.includes('layout-shift'));
  await expect(page.locator('[data-cls]')).toHaveText(cls ? '0.0000' : '未対応');
});
