// The index cycles through structural choices; the seed varies dimensions, selectors and colours.
// Keep HTML, CSS and action as data so a failing browser row can be replayed without the generator.
import {random} from './layout-fuzz.mjs';

function values(seed, index) {
  const r = random(Math.imul(seed, 0x9e3779b1) ^ Math.imul(index + 1, 0x85ebca77));
  const pick = list => list[Math.floor(r() * list.length)];
  return {pick, width: pick([320, 375, 480, 768, 1024]), height: pick([320, 480, 600]),
    size: 24 + Math.floor(r() * 48), delta: pick([8, 12, 16, 24, 32])};
}
const doc = body => `<!doctype html><html lang="en"><body>${body}</body></html>`;

export function paintCase(seed, index) {
  const {pick, width, height, size} = values(seed, index);
  const form = index % 8 === 7 ? 'inherited' : ['direct', 'group', 'use', 'gradient'][index % 4];
  const wrap = ['plain', 'nested', 'media'][(index >> 2) % 3];
  const important = Math.floor(index / 12) % 2 === 1 ? '!important' : '';
  const swatch = pick(['#008080', '#2060cc', '#a02060']);
  const shape = `<rect id="tile" class="ink" width="${size}" height="${size}"/>`;
  const svg = body => `<svg width="${size}" height="${size}">${body}</svg>`;
  const selector = pick(['.ink', '#tile', 'rect.ink', 'svg .ink', 'g > .ink, svg > rect', '[id="tile"]']);
  let graphic = svg(form === 'group' ? `<g>${shape}</g>` : shape);
  let paint = `${selector}{fill:${swatch}}`;
  if (form === 'use') graphic = svg('<use href="#tile"/>') + svg(`<defs><g>${shape}</g></defs>`);
  if (form === 'gradient') {
    graphic = svg(`<defs><linearGradient id="r"><stop class="tone"/></linearGradient></defs><rect width="${size}" height="${size}" fill="url(#r)"/>`);
    paint = `.tone{stop-color:${swatch}}`;
  }
  if (form === 'inherited') {
    graphic = svg(`<rect width="${size}" height="${size}" fill="url(#r)"/>`) +
      `<div style="height:${height + 50}px"></div><div class="palette">` +
      svg('<defs><linearGradient id="r"><stop stop-color="currentColor"/></linearGradient></defs>') + '</div>';
    paint = `.palette{color:${swatch}}`;
  }
  const layers = '@layer first{.absent{opacity:0}}' +
    `@layer second{.strip{background:#123${important}}}@layer first{.strip{background:#fed${important}}}`;
  const css = '*{margin:0}svg{display:block}.strip{height:32px}' + paint +
    (wrap === 'nested' ? `@layer outer{${layers}}` : wrap === 'media' ? `@media(min-width:${width}px){${layers}}` : layers);
  return {seed, index, form, wrap, important, width, height, paint, html: doc(graphic + '<div class="strip"></div>'), css};
}

const actions = ['hover', 'focus', 'focus-visible', 'focus-within', 'tab', 'click', 'resize', 'insert', 'carousel', 'animation'];
const effects = ['height', 'padding-bottom', 'border-bottom', 'margin-bottom', 'outline', 'background-color', 'transform', 'opacity'];

export function shiftCase(seed, index) {
  const {width, height, size, delta} = values(seed, index);
  const action = actions[index % actions.length], effect = effects[Math.floor(index / actions.length) % effects.length];
  const gated = (index + seed) % 7 === 0;
  const media = (index + seed) % 2 ? `(min-width:${width + Number(gated)}px)` : `(max-height:${height - Number(gated)}px)`;
  const initial = effect === 'height' && (index + seed) % 3 === 0 ? size + delta * 2 : size;
  const state = action === 'hover' ? ':hover' : ['tab', 'click'].includes(action) ? ':focus' : ':' + action;
  const interactive = !['resize', 'insert', 'carousel', 'animation'].includes(action);
  const change = {height: `${size + delta}px`, 'padding-bottom': `${delta}px`, 'margin-bottom': `${delta}px`,
    'border-bottom': `${delta}px solid red`, outline: '3px solid red', 'background-color': 'red', transform: 'translateX(4px)', opacity: '0.6'}[effect];
  let trigger = '<div class="trigger" tabindex="0" role="button" aria-label="Expand"></div>';
  let base = `.trigger{height:${initial}px;background:#225}`;
  let rule = `.trigger${interactive ? state : '.changed'}{${effect}:${change}}`;
  if (action === 'insert') {
    rule = `.new{height:${delta}px}`;
  } else if (action === 'animation') {
    // Start well after navigation; finishing via WAAPI samples the final CSS frame deterministically.
    base += `@keyframes change{to{${effect}:${change}}}`;
    rule = '.trigger{animation:change 1s linear 60s forwards}';
  } else if (action === 'carousel') {
    trigger = '<section class="trigger" aria-roledescription="carousel" aria-label="Slides"><div class="one" aria-roledescription="slide"></div><div class="two" aria-roledescription="slide" hidden></div></section>';
    base = `.one,.two{height:${initial}px;background:#225}`;
    rule = `.two{${effect}:${change}}`;
  }
  const layout = ['block', 'grid', 'flex'][(index + seed) % 3];
  const container = {block: 'display:block', grid: 'display:grid;grid-template-columns:minmax(0,1fr)', flex: 'display:flex;flex-direction:column'}[layout];
  const css = `*{margin:0}main{${container}}#story{height:64px;background:#08a}${base}@media ${media}{${rule}}`;
  const html = doc('<div style="height:16px"></div><main>' + trigger + '<div id="story" data-veriss="noshift: story"></div></main>');
  return {seed, index, action, effect, gated, layout, width, height, html, css};
}

export function layerCase(seed, index) {
  const {width, height, delta} = values(seed, index);
  const condition = ['min-width', 'max-width', 'min-height', 'max-height'][index % 4];
  const dimension = condition.endsWith('width') ? width : height;
  const bound = dimension + [-1, 0, 1][Math.floor(index / 4) % 3];
  const order = (index + seed) % 2 ? 'base,theme' : 'theme,base';
  const important = Math.floor(index / 2) % 2 ? '!important' : '';
  const css = `*{margin:0}@layer ${order};@layer base{.lead{height:${height - delta}px${important}}}` +
    `@media (${condition}:${bound}px){@layer theme{.lead{height:${height + delta}px${important}}}}` +
    '.tile{height:4px;background:red}';
  return {seed, index, width, height, condition, bound, order, important, css,
    html: doc('<div class="lead"></div><div class="tile"></div>')};
}

// Place the source entirely below the fold. Vary how the paint reaches it and move
// the sharp upper edge by one pixel to either side of the viewport boundary.
export function inkCase(seed, index) {
  const {pick, width, height, size, delta} = values(seed, index);
  const modes = ['sheet', 'inline', 'media', 'inactive-media', 'clipped'];
  const mode = modes[Math.floor(index / 12) % modes.length];
  const gap = pick([2, 5, 9]), distance = 1 + gap;
  const reach = distance + pick([-1, 0, 1, 12]);
  const shadow = `0 -${reach}px 0 #06c`;
  const paints = [
    ['shadow', `box-shadow:${shadow}`], ['mixed', `box-shadow:inset 0 1px red,${shadow}`],
    ['spread', `box-shadow:0 0 0 ${reach}px #06c`], ['inset', `box-shadow:inset ${shadow}`],
    ['outline', `outline:${reach}px solid #06c`], ['offset', `outline:2px solid #06c;outline-offset:${reach - 2}px`],
    ['drop-shadow', `filter:drop-shadow(0 -${reach}px 0 #06c)`], ['blur', `filter:blur(${delta}px)`],
    ['var', `--shadow:${shadow};box-shadow:var(--shadow)`], ['down', 'box-shadow:0 16px 0 blue'],
    ['text', 'text-shadow:0 -32px 0 #06c'], ['none', 'box-shadow:none;outline:none;filter:none'],
  ];
  const [effect, decl] = paints[index % paints.length];
  const ink = mode === 'inline' ? '' : `.ink{${decl}}`;
  const css = `*{margin:0}.lead{height:${height + 1}px}.gap{height:${gap}px}.ink{width:${size}px;margin-left:32px}` +
    `.body{height:40px;background:#777}.tail{height:66px}` +
    (mode === 'clipped' ? '.holder{overflow:hidden}' : '') +
    (mode.endsWith('media') ? `@media(min-width:${width + Number(mode === 'inactive-media')}px){${ink}}` : ink);
  const html = doc('<div class="lead"></div><div class="gap"></div><div class="holder">' +
    `<div class="ink"${mode === 'inline' ? ` style="${decl}"` : ''}><div class="body" data-veriss="text: free">${effect === 'text' ? 'Ink' : ''}</div></div></div><div class="tail"></div>`);
  return {seed, index, width, height, effect, mode, distance, reach, html, css};
}
