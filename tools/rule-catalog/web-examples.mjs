import {readFileSync, writeFileSync, mkdirSync, copyFileSync} from 'node:fs';
import {join} from 'node:path';
import {buildEditorPatterns} from './editor-patterns.mjs';
import {buildLayoutDiff} from './layout-diff.mjs';
import {buildModalPreview} from './modal-preview.mjs';
import {buildPress} from './press.mjs';
import {buildSignal} from './signal-motion.mjs';
import {fileURLToPath} from 'node:url';
import {generateSkeleton, packSkeleton} from '../../packages/veriss/src/skeleton.mjs';
import {content, header, footer, css, viewport, boxes} from '../../examples/browser/route.mjs';
import {examples, sides} from './examples.mjs';
import {run, reset} from './run.mjs';

const exampleDir = fileURLToPath(new URL('../../examples/browser/', import.meta.url));
const runtimeDir = fileURLToPath(new URL('../../packages/veriss/src/', import.meta.url));
const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const patterns = [
  ['overflow', 'グリッドがはみ出す', '3列目が画面から消える', '固定幅の3列を、画面の幅に合わせて伸び縮みする列に変えます。', 6],
  ['contrast', '文字が読みにくい', '薄い文字が背景に溶け込む', '背景は白のまま、本文の色だけを変えて読みやすさを比べます。', 9],
  ['target', 'ボタンを押しにくい', '隣のボタンに指が当たる', 'ボタンの面積と間隔を広げると、同じ3つの操作を選びやすくなります。', 9],
  ['occluded', 'クリックが届かない', 'ボタンの一部を別の箱が覆う', '赤い箱を移動し、青いボタンを押せる範囲を取り戻します。', 9],
  ['aria', '状態が伝わらない', '見た目が同じでも、オン・オフが伝わらない', 'スイッチの状態を支援技術に伝える属性を、HTML の差分で確認できます。', 10],
  ['unknown', '解析の限界を知る', '先頭の文字を大きくすると行高が決まらない', 'この書き方には Unknown が返ります。右は文字を色で強調する検証可能な例です。', 13],
];

export function siteHeader(prefix) {
  return `<header class="top"><div class="bar"><a class="wordmark" href="${prefix || './'}"><span class="brand-mark" aria-hidden="true">v</span>veriss</a><nav aria-label="サイト"><a href="${prefix || './'}"${prefix ? '' : ' aria-current="page"'}>パターン図鑑</a><a href="${prefix}examples/"${prefix ? ' aria-current="page"' : ''}>実行例</a><a href="https://github.com/mizchi/veriss">GitHub ↗</a></nav></div></header>`;
}

export function renderPatterns(sections) {
  const menu = patterns.map(([id, label]) => `<a href="#case-${id}" data-case="${id}">${label}<span aria-hidden="true">↗</span></a>`).join('');
  const articles = patterns.map(([id, , title, lead, role]) => {
    const example = examples.find(ex => ex.id === id);
    const figures = sides(example).map(s => {
      const result = run(s);
      const src = `<!doctype html><html lang="ja"><meta charset="utf-8"><style>${reset}${s.css}</style><body>${s.html}</body></html>`;
      const ok = s.side === 'ok';
      const code = [s.extra, (!s.extra || s.html !== example.html) && s.html].filter(Boolean).join('\n');
      const codes = [...new Set(result.findings.map(f => f.code))];
      const verdict = {verified: '検証済み', violated: '違反を検出', unknown: '判定不能'}[result.status] ?? result.status;
      return `<div class="specimen"><div class="pane-label ${ok ? 'fixed' : 'broken'}"><b>${ok ? '修正後' : '修正前'}</b><span>${s.shot} px</span></div>
        <div class="board"><div class="fit" data-width="${s.shot}" data-height="90"><template><iframe sandbox="" tabindex="-1" title="${title}・${ok ? '修正後' : '修正前'}" width="${s.shot}" height="90" srcdoc="${escape(src)}"></iframe></template></div></div>
        <p class="caption">${escape(s.caption)}</p><div class="verdict"><b>${escape(verdict)}</b>${codes.map(c => `<code>${escape(c)}</code>`).join('')}</div><details><summary>該当するコード</summary><pre>${escape(code)}</pre></details></div>`;
    }).join('');
    return `<article class="case" id="case-${id}" data-panel="${id}"><h3>${title}</h3><p class="case-lead">${lead}</p><div class="pair">${figures}</div><a class="rule-link" href="#${sections[role - 1].id}">関連する検査ルールを見る →</a></article>`;
  }).join('');
  return `<div class="explorer"><nav class="choices" aria-label="症状を選択">${menu}<a href="examples/modal/">モーダルの表示を比べる</a><a href="examples/diff/">CSS 差分の反例を開く</a><a href="examples/press/">PRISM PRESS · Svelte 印刷室</a></nav><div class="panels">${articles}</div></div>`;
}

export async function buildDemo(out) {
  const dir = join(out, 'examples');
  mkdirSync(dir, {recursive: true});
  const page = (inner, style = css) => `<!doctype html><html lang="ja"><head><meta charset="utf-8"><title>読み込み比較用の記事</title>${style ? '<style>' + style + '</style>' : ''}</head><body>${inner}</body></html>`;
  const plan = generateSkeleton(page(header + '<main data-veriss="skeleton: outlet">' + content + '</main>' + footer, ''), {css, viewport, boxes});
  if (plan.status !== 'ready') throw new Error('Could not verify the example: ' + plan.reasons.join(', '));
  const packed = JSON.stringify(packSkeleton(plan));
  writeFileSync(join(dir, 'route.json'), packed);
  writeFileSync(join(dir, 'frame.html'), page(header + '<main data-veriss="skeleton: outlet"></main><template id="content">' + content + '</template><template id="footer">' + footer + '</template><script type="module" src="frame.mjs"></script>'));
  for (const f of ['runtime.mjs', 'veriss-attribute.mjs', 'motion.mjs', 'skeleton-unpack.mjs', 'skeleton-vocabulary.mjs']) copyFileSync(join(runtimeDir, f), join(dir, f));
  for (const f of ['frame.mjs', 'lab.mjs']) copyFileSync(join(exampleDir, f), join(dir, f));
  buildLayoutDiff(dir, exampleDir, siteHeader('../../'));
  buildModalPreview(dir, exampleDir, siteHeader('../../'));
  await buildPress(dir, exampleDir);
  buildSignal(dir, exampleDir);
  buildEditorPatterns(dir, exampleDir);
  const tpl = readFileSync(join(exampleDir, 'index.html'), 'utf8');
  writeFileSync(join(dir, 'index.html'), tpl.replace('<!--HEADER-->', siteHeader('../'))
    .replace('<!--PLAIN-->', String(Buffer.byteLength(JSON.stringify(plan)))).replace('<!--PACKED-->', String(Buffer.byteLength(packed))));
}
