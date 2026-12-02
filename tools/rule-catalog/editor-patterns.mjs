import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { verifyMotion } from './signal-motion.mjs';
import { patterns } from '../../examples/browser/signal/patterns/program.mjs';

export function compilePatterns(css, frames) {
  const timings = new Map(),
    rules = [];
  for (const p of patterns)
    for (const t of p.tracks) {
      const shorthand = t.name + ' ' + t.ms + 'ms ' + t.ease + ' ' + t.delay + 'ms both';
      if (!timings.has(t.name)) timings.set(t.name, new Set());
      timings.get(t.name).add(shorthand);
      rules.push(
        `#scope[data-mode="${p.id}"] .surface[aria-hidden="true"] ${t.target}{animation:${shorthand};animation-play-state:paused}`,
      );
    }
  const checked = verifyMotion(css, frames, timings);
  if (checked.length !== timings.size) throw Error('A motion track references missing keyframes');
  return frames + '\n@media (prefers-reduced-motion:no-preference){\n' + rules.join('\n') + '\n}\n';
}

function contours() {
  return Array.from({ length: 7 }, (_, i) => {
    const points = Array.from({ length: 96 }, (_, n) => {
      const a = (n * Math.PI) / 48;
      const r = (23 + i * 10) * (1 + 0.17 * Math.cos(3 * a + i * 0.08) + 0.06 * Math.sin(5 * a));
      return (
        (n ? 'L' : 'M') + (128 + r * Math.cos(a)).toFixed(2) + ',' + (105 + r * 0.8 * Math.sin(a)).toFixed(2)
      );
    });
    return '<path class="contour" d="' + points.join(' ') + ' Z"/>';
  }).join('\n');
}

export function buildEditorPatterns(dir, source) {
  const src = join(source, 'signal/patterns'),
    out = join(dir, 'signal/patterns');
  mkdirSync(out, { recursive: true });
  const read = (f) => readFileSync(join(src, f), 'utf8');
  writeFileSync(join(out, 'motion.css'), compilePatterns(read('style.css'), read('frames.css')));
  const choices = patterns.map(
    (p, i) =>
      `<button type="button" data-choice="${p.id}" aria-pressed="${i === 0}" data-anchor><span>${p.label}</span><small>${p.medium}</small></button>`,
  );
  const descriptions = patterns.map(
    (p, i) =>
      `<div data-description="${p.id}" aria-hidden="${i !== 0}"><h2>${p.title}</h2><p>${p.note}</p></div>`,
  );
  writeFileSync(
    join(out, 'index.html'),
    read('index.html')
      .replace('<!--CHOICES-->', choices.join('\n'))
      .replace('<!--DESCRIPTIONS-->', descriptions.join('\n'))
      .replace('<!--CONTOURS-->', contours())
      .replace('<!--DIAL-MARKS-->', Array.from({length: 9}, (_, i) =>
        `<path d="M0 -55v-10" transform="rotate(${-120 + i * 30})"/>`).join('')),
  );
  for (const file of ['style.css', 'lab.mjs', 'program.mjs']) copyFileSync(join(src, file), join(out, file));
  const req = createRequire(join(source, 'package.json'));
  const three = dirname(req.resolve('three'));
  req('esbuild').buildSync({
    entryPoints: [join(src, 'array.mjs')],
    outfile: join(out, 'array.mjs'),
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    minify: true,
    legalComments: 'inline',
  });
  copyFileSync(join(three, '../LICENSE'), join(out, 'three-LICENSE.txt'));
}
