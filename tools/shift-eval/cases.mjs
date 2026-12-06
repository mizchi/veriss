// Hover cases for shift-eval: a container of four boxes, the second (.t) changes on :hover. The index cycles through the
// container and the effect; the seed varies sizes, the change and the viewport. Effects that move no layout box
// (transform, outline, background) are the controls; a media query that does not match the viewport gates some cases off.
const rng = seed => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const containers = {
  block: 'display:block',
  column: 'display:flex;flex-direction:column;align-items:flex-start',
  row: 'display:flex;flex-direction:row;align-items:flex-start',
  wrap: 'display:flex;flex-direction:row;flex-wrap:wrap;align-items:flex-start',
  grid: 'display:grid;grid-template-columns:repeat(2,minmax(0,1fr))',
};
const effects = {
  height: d => `height:calc(var(--h) + ${d}px)`,
  width: d => `width:calc(var(--w) + ${d}px)`,
  'padding-bottom': d => `padding-bottom:${d}px`,
  'margin-top': d => `margin-top:${d}px`,
  'border-bottom': d => `border-bottom:${d}px solid #000`,
  transform: d => `transform:translateY(${d}px)`,
  outline: d => `outline:${d}px solid red`,
  background: () => 'background:#c00',
};
export const hoverCase = (seed, index) => {
  const r = rng(Math.imul(seed, 0x9e3779b1) ^ Math.imul(index + 1, 0x85ebca77)), pick = list => list[Math.floor(r() * list.length)];
  const names = Object.keys(containers), kinds = Object.keys(effects);
  const container = names[index % names.length], effect = kinds[Math.floor(index / names.length) % kinds.length];
  const width = pick([320, 390, 768, 1024]), height = pick([480, 700, 900]), d = pick([4, 8, 13, 24, 40]);
  const w = 40 + Math.floor(r() * 120), h = 20 + Math.floor(r() * 60);
  const gated = r() < 0.15;
  const rule = `.t:hover{${effects[effect](d)}}`;
  const css = `*{margin:0;box-sizing:border-box}html,body{display:block}.m{${containers[container]};gap:${pick([0, 6, 10])}px;padding:8px}`
    + `.m>div{--w:${w}px;--h:${h}px;width:var(--w);height:var(--h);background:#99a}`
    + (gated ? `@media (min-width:${width + 1}px){${rule}}` : rule);
  const html = '<html lang="en"><body><main class="m"><div class="a"></div><div class="t"></div><div class="b"></div><div class="c"></div></main></body></html>';
  return { seed, index, container, effect, gated, width, height, html, css, target: '.t' };
};
