// Generate snapshots for the work-budget investigation (#56).
// Both stylesheets render the same Japanese admin list. The per-cell rule differs only in its selector.
import {mkdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';

const [directory, ...sizes] = process.argv.slice(2);
const counts = sizes.length ? sizes.map(Number) : [32, 64, 96];
const maxRows = Math.floor((2048 - 9) / 5); // The box-tree limit, minus the header and document elements.
if (!directory || counts.some(n => !Number.isSafeInteger(n) || n < 1 || n > maxRows) || new Set(counts).size !== counts.length) {
  console.error(`usage: node tools/admin-work-snapshots.mjs <directory> [row counts from 1 to ${maxRows}]`);
  process.exit(2);
}

const base = `
* { box-sizing: border-box; margin: 0; padding: 0; }
html {
  font-family: "Noto Sans JP", sans-serif;
  font-size: 14px;
  line-height: 20px;
  color: #171717;
  background: #fff;
  overflow-y: auto;
}
body { display: block; }
main { display: block; padding: 12px; }
h1 { font-size: 18px; line-height: 28px; font-weight: 700; }
.columns, .row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 64px 64px 64px;
  gap: 6px;
  min-height: 32px;
  align-items: center;
}
.columns span, .row span, .row a { display: block; color: #171717; }
.row a { min-height: 28px; text-decoration: underline; }
.row a:focus-visible { outline: 2px solid #1357b4; outline-offset: 0px; }
@media (min-width: 720px) {
  .columns, .row { grid-template-columns: minmax(0, 1fr) 100px 110px 100px; }
}
`;

mkdirSync(directory, {recursive: true});
for (const count of counts) {
  const rows = [], classRules = [], attributeRules = [];
  for (let row = 0; row < count; row++) {
    const cells = [['span', `会社 ${101 + row}`], ['span', 5010 + row], ['a', '確認'], ['span', row % 2 ? '今週' : '今月']];
    const content = cells.map(([tag, text], column) => {
      const id = `item-${row}-${column}`, href = tag === 'a' ? ` href="/records/${row}"` : '';
      const style = `{ background-color: ${row % 2 ? '#edf2ff' : '#fff'}; padding-left: ${column === 0 ? 4 : 2}px; color: #171717; }`;
      classRules.push(`.${id}${style}`);
      attributeRules.push(`${tag}[data-cell="${id}"]${style}`);
      return `<${tag} class="${id}" data-cell="${id}"${href}>${text}</${tag}>`;
    });
    rows.push(`<div class="row">${content.join('')}</div>`);
  }
  const html = '<!doctype html><html lang="ja"><body><main><h1>今月の会社</h1>'
    + '<div class="columns"><span>会社</span><span>番号</span><span>確認</span><span>時間</span></div>'
    + rows.join('') + '</main></body></html>';
  for (const [kind, rules] of [['class', classRules], ['attribute', attributeRules]]) {
    const path = join(directory, `${kind}-${count}.json`);
    writeFileSync(path, JSON.stringify({html, css: base + rules.join('\n')}), {flag: 'wx'});
  }
}
