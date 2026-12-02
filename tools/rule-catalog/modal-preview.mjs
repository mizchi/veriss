import {copyFileSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {analyzeHTML} from '../../packages/veriss/src/html.mjs';

const cases = [
  {
    id: 'position', title: '開くと左上に寄る', code: 'W_CSS_DIALOG_NOT_CENTRED',
    note: '「両方を開く」を押すと、余白を消すリセットがダイアログにも届く様子が分かります。修正後は margin: auto で中央に戻ります。',
    before: '* { margin: 0; }', after: '* { margin: 0; }\ndialog { margin: auto; }',
  },
  {
    id: 'closed', title: '閉じても画面に残る', code: 'W_LAYOUT_DIALOG_CLOSED_SHOWN',
    note: '両方を開いてから閉じてみてください。修正前は open 属性が外れても CSS が本体を表示し続けます。[open] のときだけ grid を使うと、本体も消えます。',
    before: 'dialog { display: grid; }', after: 'dialog[open] { display: grid; }',
  },
];

// Link the exact rule code in the catalog to its matching interactive example.
export const modalLinks = new Map(cases.map(({code, id}) => [code, 'examples/modal/#' + id]));

export function buildModalPreview(dir, source, header) {
  const out = join(dir, 'modal');
  mkdirSync(out, {recursive: true});
  const read = file => readFileSync(join(source, 'modal', file), 'utf8');
  const frame = read('frame.html'), baseCSS = read('frame.css');
  const sections = cases.map(({id, title, note, code, before, after}) => {
    const articles = [[before, 'before', '修正前'], [after, 'after', '修正後']].map(([snippet, side, label]) => {
      const css = baseCSS + snippet;
      const doc = frame.replace('<!--STYLE-->', `<style>${css}</style>`);
      const report = analyzeHTML(frame, {name: 'Modal', css, viewport: {min: 240, max: 640, height: {min: 190, max: 190}}});
      const found = (report.layoutWarnings ?? []).some(w => w.code === code);
      if (found !== (side === 'before')) throw Error(`${id}/${side}: unexpected result for ${code}`);
      const filename = id + '-' + side + '.html';
      writeFileSync(join(out, filename), doc);
      return `<article><div class="pane-label ${found ? 'broken' : 'fixed'}"><h3>${label}</h3></div>
<iframe src="${filename}" title="${title}・${label}"></iframe>
<div class="result"><p role="status" aria-label="${label}の表示状態"></p><p>静的検査 · ${found ? '警告を検出' : 'この警告なし'}</p><pre>${snippet}</pre></div></article>`;
    }).join('\n');
    return `<section class="modal-case" id="${id}" aria-labelledby="${id}-title"><h2 id="${id}-title">${title}</h2>
<code>${code}</code><p>${note}</p><div class="lab-tools">
<button type="button" data-action="open" disabled>両方を開く</button><button type="button" data-action="close" disabled>両方を閉じる</button>
</div><div class="pair demo-pair">${articles}</div></section>`;
  }).join('\n');
  writeFileSync(join(out, 'index.html'), read('index.html').replace('<!--HEADER-->', header).replace('<!--CASES-->', sections));
  copyFileSync(join(source, 'modal/preview.mjs'), join(out, 'preview.mjs'));
}
