import { test, expect } from '@playwright/test';
import { PNG } from 'pngjs';
import { analyzeInlineSVG } from '../packages/veriss/src/html.mjs';

const image = (content, semantics = 'role="img" aria-label="Relay"') =>
  `<svg width="40" height="40" viewBox="-10 -10 20 20" overflow="visible" ${semantics}>${content}</svg>`;
const framing =
  '<style>*{box-sizing:border-box}body{margin:0;background:white}.cell{overflow:hidden;display:grid;place-items:center;width:80px;height:80px}svg{display:block}</style>';

test('SVG bounds match painted pixels for fills, strokes, paths, translations and an explicit clip', async ({
  page,
}) => {
  const cases = [
    '<rect x="-10" y="-10" width="20" height="20"/>',
    '<circle r="10" fill="none" stroke="black" stroke-width="2"/>',
    '<ellipse cx="1" rx="10" ry="4"/>',
    '<path d="M-10 -10h20v20h-20z"/>',
    '<path d="M-10 0h24l-12 9z"/>',
    '<line x1="-9" y1="-9" x2="9" y2="9" stroke="black" stroke-width="2" stroke-linecap="round"/>',
    '<defs><clipPath id="crop"><rect x="-9" y="-9" width="18" height="18"/></clipPath></defs><g clip-path="url(#crop)"><path d="M-30 9 Q0 -90 30 9Z"/></g>',
  ];
  let seed = 20261202;
  const random = (n) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed % n;
  };
  for (let i = 0; i < 40; i++) {
    const x = random(19) - 9,
      y = random(19) - 9;
    const r = 2 + random(6);
    cases.push(
      `<g transform="translate(${x} ${y})">${
        i % 2
          ? `<circle r="${r}" stroke="black" stroke-width="2"/>`
          : `<rect x="-2" y="-2" width="${2 * r}" height="${r}"/>`
      }</g>`,
    );
  }
  await page.setViewportSize({ width: 640, height: 600 });
  const images = cases.map((shape) => image(shape));
  await page.setContent(
    framing +
      '<main style="display:grid;grid-template-columns:repeat(8,80px)">' +
      images.map((s) => '<div class="cell">' + s + '</div>').join('') +
      '</main>',
  );
  const png = PNG.sync.read(await page.screenshot({ scale: 'css' }));
  let passed = 0,
    failed = 0;
  images.forEach((svg, i) => {
    const verdict = analyzeInlineSVG(svg);
    const x0 = (i % 8) * 80,
      y0 = Math.floor(i / 8) * 80;
    let outside = 0,
      drawn = 0;
    for (let y = 0; y < 80; y++)
      for (let x = 0; x < 80; x++) {
        const p = 4 * ((y0 + y) * png.width + x0 + x);
        if (png.data[p] > 160) continue;
        drawn++;
        if (x < 20 || x >= 60 || y < 20 || y >= 60) outside++;
      }
    expect(drawn, cases[i]).toBeGreaterThan(0);
    expect(verdict.status, cases[i]).toBe(outside ? 'violated' : 'verified');
    if (outside) failed++;
    else passed++;
  });
  expect(passed).toBeGreaterThan(5);
  expect(failed).toBeGreaterThan(5);
});

test('SVG names and hidden keyboard stops match browser accessibility and focus behavior', async ({
  page,
}) => {
  const shape = '<circle r="6"/>';
  for (const [attrs, prefix, expected] of [
    ['role="img" aria-label="Relay"', '', 'Relay'],
    ['role="img"', '<title>Dial</title>', 'Dial'],
    ['role="img" aria-labelledby="title" aria-label="Fallback"', '<title id="title">Map</title>', 'Map'],
    ['role="img" aria-labelledby="missing" aria-label="Fallback"', '', 'Fallback'],
    ['role="img" aria-labelledby="empty"', '<title id="empty"></title>', ''],
    ['role="img"', '', ''],
  ]) {
    const html = image(prefix + shape, attrs);
    await page.setContent(html);
    await expect(page.getByRole('img')).toHaveAccessibleName(expected);
    expect(analyzeInlineSVG(html).status).toBe(expected ? 'verified' : 'violated');
  }
  for (const index of ['0', '-1']) {
    const html = image('<g id="inside" tabindex="' + index + '">' + shape + '</g>', 'aria-hidden="true"');
    await page.setContent('<button id="before">Before</button>' + html + '<button id="after">After</button>');
    await expect(page.getByRole('img')).toHaveCount(0);
    await page.locator('#before').focus();
    await page.keyboard.press('Tab');
    const inside = await page.locator('#inside').evaluate((e) => e === document.activeElement);
    expect(inside).toBe(index === '0');
    expect(analyzeInlineSVG(html).diagnostics.some((d) => d.code === 'E_A11Y_SVG_HIDDEN_FOCUS')).toBe(inside);
  }
});
