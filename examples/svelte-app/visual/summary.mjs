// Prints, per shot, the numbers INTENT.md's claims are judged on (from visual/out/measure.json).
import {readFileSync} from 'node:fs';
const lum = rgb => { const [r, g, b] = rgb.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return ((x + 0.05) / (y + 0.05)).toFixed(2); };
const m = JSON.parse(readFileSync(new URL('out/measure.json', import.meta.url)));
for (const [name, s] of Object.entries(m)) {
  const h = s.header, f = s.form;
  const sameLine = Math.abs((h.title.y + h.title.h / 2) - (h.badge.y + h.badge.h / 2)) < 2 && h.badge.x > h.title.x + h.title.w;
  const formRow = f.add && Math.abs(f.add.y - f.input.y) < 8 ? 'one row' : (f.add && f.add.y > f.input.y + f.input.h - 1 && Math.abs(f.add.w - f.form.w) < 1 ? 'button under, full width' : 'other');
  const tw = s.tabs.map(t => t.box.w), tabsEqual = Math.max(...tw) - Math.min(...tw) < 1.5, tabsRow = new Set(s.tabs.map(t => t.box.y)).size === 1;
  const cols = s.list.columns ? s.list.columns.split(' ').length : 0;
  const rows = {}; for (const c of s.cards) (rows[c.box.y] ??= []).push(c);
  const buttonsAligned = Object.values(rows).every(r => new Set(r.map(c => c.button.box.y)).size === 1);
  const cw = s.cards.map(c => c.box.w), cardWidths = !cw.length || Math.max(...cw) - Math.min(...cw) < 0.5;
  console.log(name.padEnd(16), `scroll ${s.scrollWidth}/${s.viewport}`, `header ${sameLine ? 'one line' : 'BROKEN'} badge ${h.badgeClientWidth}>=${h.badgeScrollWidth} "${h.badgeName}"`,
    `| form ${formRow} input ${f.input.w}`, `| tabs ${tabsRow ? 'row' : 'WRAP'} ${tabsEqual ? 'equal' : 'UNEQUAL ' + tw}`, `| cols ${cols} gap ${s.list.gap} main ${s.main.x},${s.main.w}`,
    `| buttons ${buttonsAligned ? 'aligned' : 'NOT aligned'} cards ${cardWidths ? 'same width' : 'DIFFERENT widths'} ${s.cards.length ? 'first card y ' + s.cards[0].box.y : 'empty y ' + s.empty?.box.y}`,
    `| tabs y ${s.tabs[0].box.y} form y ${f.input.y}`);
  for (const c of s.cards.filter(c => c.read || c.title.clipped || c.author.clipped)) console.log(''.padEnd(16), `card "${c.title.text.slice(0, 24)}" read=${c.read} title ${c.title.lines} lines clipped=${c.title.clipped} contrast ${contrast(c.title.color, c.bg)} | author clipped=${c.author.clipped} ${c.author.textOverflow} contrast ${contrast(c.author.color, c.bg)} | card w ${c.box.w} button "${c.button.text}" <${c.button.tag}>`);
  if (s.scoped) console.log(''.padEnd(16), 'scoped', JSON.stringify(s.scoped));
}
