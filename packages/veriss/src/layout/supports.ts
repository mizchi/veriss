// @supports conditions (CSS Conditional 3 §6), decided only where the answer is known for every target browser:
// a declaration or selector in the tables below is supported (checked against CSS.supports in Chromium, Firefox and
// WebKit: e2e/layout-supports.spec.mjs). Anything else — an unknown feature, a value outside the table, a malformed
// condition — is undefined, so the rules it guards stay Unknown rather than being guessed.
//
//   supportsCondition('(display: grid) and (gap: 1rem)') → true
//   supportsCondition('not (display: grid)')             → false
//   supportsCondition('(foo: bar)')                      → undefined

const length = /^(?:0|-?\d*\.?\d+(?:px|rem|em|%|vw|vh|ch|svw|lvw|dvw|svh|lvh|dvh|cqi|cqb|cqw|cqh))$/;
// A length, auto, or a math function in the shapes checked against the browsers: min(a, b), max(a, b), clamp(a, b, c)
// of lengths, and calc(a + b) / calc(a - b) with spaces around the operator. Anything looser is not decided.
const L = '(?:0|-?\\d*\\.?\\d+(?:px|rem|em|%|vw|vh|ch|svw|lvw|dvw|svh|lvh|dvh|cqi|cqb|cqw|cqh))';
const math = new RegExp(`^(?:(?:min|max)\\(${L}, ${L}\\)|clamp\\(${L}, ${L}, ${L}\\)|calc\\(${L} [-+] ${L}\\))$`);
const sizeLike = (v: string) => v === 'auto' || length.test(v) || math.test(v);
// Named colours: a selection (an unlisted name is not decided); colour functions with numeric arguments only.
const named = new Set(['transparent', 'currentcolor', 'black', 'white', 'red', 'green', 'blue', 'yellow', 'orange', 'purple', 'gray', 'grey', 'silver', 'navy', 'teal', 'maroon', 'olive', 'lime', 'aqua', 'fuchsia', 'pink', 'brown', 'gold', 'indigo', 'violet', 'crimson', 'tomato', 'coral', 'salmon', 'khaki', 'beige', 'ivory', 'lavender', 'tan', 'plum', 'orchid', 'cyan', 'magenta', 'rebeccapurple']);
const N = '-?\\d*\\.?\\d+%?';
const colourFn = new RegExp(`^(?:rgba?\\(${N}(?:,? ${N}){2}(?: / ${N}|, ${N})?\\)|hsla?\\(${N}(?:deg)?(?:,? ${N}){2}(?: / ${N}|, ${N})?\\)|(?:oklch|oklab|lab|lch)\\(${N}(?: ${N}){2}(?: / ${N})?\\))$`);
const colour = (v: string): boolean => /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.test(v) || named.has(v) || colourFn.test(v)
  || (/^color-mix\(in (?:srgb|oklch|oklab|hsl|lab|lch|srgb-linear|display-p3), ([^,()]+|[a-z]+\([^)]*\)), ([^,()]+|[a-z]+\([^)]*\))\)$/.test(v) && ((): boolean => { const [, a, b] = /, (.+), (.+)\)$/.exec(v)!; return [a, b].every(c => colour(c.replace(/ \d+%$/, ''))); })());
const lengths = (v: string, n: number) => { const parts = v.split(' '); return parts.length <= n && parts.every(sizeLike); };
// property → the values (a test on the trimmed, lowercased value) every target browser supports.
export const supportedDeclarations: Record<string, any> = {
  display: (v: any) => ['grid', 'inline-grid', 'flex', 'inline-flex', 'contents', 'flow-root', 'block', 'inline-block', 'none', 'inline flex', 'inline grid', 'block flex', 'block grid', 'block flow', 'inline flow-root'].includes(v),
  gap: (v: string) => lengths(v, 2), 'row-gap': (v: any) => length.test(v), 'column-gap': (v: any) => length.test(v),
  'aspect-ratio': (v: any) => /^(?:auto )?\d+(?:\.\d+)?(?:\s*\/\s*\d+(?:\.\d+)?)?$/.test(v),
  position: (v: any) => ['sticky', 'relative', 'absolute', 'fixed'].includes(v),
  inset: (v: string) => lengths(v, 4),
  'object-fit': (v: any) => ['cover', 'contain', 'fill', 'none', 'scale-down'].includes(v),
  'container-type': (v: any) => ['inline-size', 'size', 'normal'].includes(v),
  overflow: (v: any) => ['clip', 'hidden', 'auto', 'scroll', 'visible'].includes(v),
  width: (v: any) => ['fit-content', 'min-content', 'max-content'].includes(v) || sizeLike(v),
  height: (v: any) => sizeLike(v),
  'grid-template-columns': (v: any) => v === 'subgrid',
  'grid-template-rows': (v: any) => v === 'subgrid',
  translate: (v: any) => /^(?:-?\d*\.?\d+px)(?:\s+-?\d*\.?\d+px)?$/.test(v),
  'text-wrap': (v: any) => ['balance', 'wrap', 'nowrap'].includes(v),
  'accent-color': (v: any) => v === 'auto' || colour(v),
  // Checklist C1: more features, each checked against CSS.supports in Chromium, Firefox and WebKit (the Playwright
  // builds; an older browser may lack some).
  color: (v: any) => colour(v),
  'inset-inline': (v: string) => lengths(v, 2), 'inset-block': (v: string) => lengths(v, 2), 'margin-inline': (v: string) => lengths(v, 2), 'margin-block': (v: string) => lengths(v, 2),
  'padding-inline': (v: string) => lengths(v, 2), 'padding-block': (v: string) => lengths(v, 2), 'border-radius': (v: string) => lengths(v, 4),
  contain: (v: string) => ['none', 'strict', 'content'].includes(v) || (() => { const p = v.split(' '); return p.every(k => ['size', 'inline-size', 'layout', 'style', 'paint'].includes(k)) && new Set(p).size === p.length && !(p.includes('size') && p.includes('inline-size')); })(),
  'overscroll-behavior': (v: any) => /^(?:auto|contain|none)(?: (?:auto|contain|none))?$/.test(v),
  'scroll-snap-type': (v: any) => /^(?:none|(?:x|y|block|inline|both)(?: (?:mandatory|proximity))?)$/.test(v),
  'scrollbar-gutter': (v: any) => ['auto', 'stable', 'stable both-edges'].includes(v), 'scrollbar-width': (v: any) => ['auto', 'thin', 'none'].includes(v),
  'backdrop-filter': (v: any) => v === 'none' || /^(?:(?:blur\((?:0|\d*\.?\d+px)\)|(?:brightness|contrast|grayscale|saturate|sepia|invert|opacity)\(\d*\.?\d+%?\)|hue-rotate\(-?\d*\.?\d+deg\))(?: |$))+$/.test(v),
  rotate: (v: any) => /^-?\d*\.?\d+(?:deg|turn|rad|grad)$/.test(v), scale: (v: any) => /^\d*\.?\d+(?: \d*\.?\d+){0,2}$/.test(v),
  'font-size': (v: any) => sizeLike(v), 'max-width': (v: any) => sizeLike(v), 'min-width': (v: any) => sizeLike(v), 'max-height': (v: any) => sizeLike(v), 'min-height': (v: any) => sizeLike(v),
  'color-scheme': (v: any) => ['normal', 'light', 'dark', 'light dark', 'dark light', 'only light', 'only dark'].includes(v),
  'field-sizing': (v: any) => ['content', 'fixed'].includes(v), 'font-size-adjust': (v: any) => v === 'none' || /^\d*\.?\d+$/.test(v),
  hyphens: (v: any) => ['none', 'manual', 'auto'].includes(v), 'place-items': (v: any) => /^(?:center|start|end|stretch|baseline)(?: (?:center|start|end|stretch|baseline))?$/.test(v),
  'text-underline-offset': (v: any) => v === 'auto' || length.test(v), '-webkit-line-clamp': (v: any) => v === 'none' || /^\d+$/.test(v),
  appearance: (v: any) => ['none', 'auto'].includes(v), 'touch-action': (v: any) => ['auto', 'none', 'manipulation', 'pan-x', 'pan-y', 'pinch-zoom', 'pan-x pan-y', 'pan-x pinch-zoom', 'pan-y pinch-zoom', 'pan-x pan-y pinch-zoom'].includes(v),
  'content-visibility': (v: any) => ['visible', 'auto', 'hidden'].includes(v),
  'contain-intrinsic-size': (v: any) => /^(?:none|(?:auto )?(?:0|\d*\.?\d+px))(?: (?:auto )?(?:0|\d*\.?\d+px))?$/.test(v),
  transform: (v: string) => v === 'none' || (() => {
    const fns = v.match(/[a-z0-9]+\([^)]*\)/g) ?? [];
    if (!fns.length || v.replace(/[a-z0-9]+\([^)]*\)/g, '').trim()) return false;
    const names = new Set(['translate', 'translatex', 'translatey', 'translatez', 'translate3d', 'scale', 'scalex', 'scaley', 'scalez', 'scale3d', 'rotate', 'rotatex', 'rotatey', 'rotatez', 'skew', 'skewx', 'skewy']);
    // Each function's arguments by kind (found by the fuzz test: rotate(45) without a unit is not a transform).
    const lengthArg = (a: string) => /^(?:0|-?\d*\.?\d+(?:px|%|em|rem))$/.test(a), numberArg = (a: any) => /^-?\d*\.?\d+$/.test(a), angleArg = (a: any) => /^(?:0|-?\d*\.?\d+(?:deg|turn|rad|grad))$/.test(a);
    const kinds: Record<string, any> = { translate: [lengthArg, 2], translatex: [lengthArg, 1], translatey: [lengthArg, 1], translatez: [(a: any) => /^(?:0|-?\d*\.?\d+(?:px|em|rem))$/.test(a), 1], translate3d: [null, 3], scale: [numberArg, 2], scalex: [numberArg, 1], scaley: [numberArg, 1], scalez: [numberArg, 1], scale3d: [numberArg, 3], rotate: [angleArg, 1], rotatex: [angleArg, 1], rotatey: [angleArg, 1], rotatez: [angleArg, 1], skew: [angleArg, 2], skewx: [angleArg, 1], skewy: [angleArg, 1] };
    return fns.every(f => {
      const [, n, list] = /^([a-z0-9]+)\((.*)\)$/.exec(f)!, args = list.split(',').map((a: string) => a.trim());
      if (!names.has(n)) return false;
      const [check, most] = kinds[n];
      if (n === 'translate3d') return args.length === 3 && lengthArg(args[0]) && lengthArg(args[1]) && /^(?:0|-?\d*\.?\d+(?:px|em|rem))$/.test(args[2]);
      return args.length >= 1 && args.length <= most && (n !== 'scale3d' || args.length === 3) && args.every(check);
    });
  })(),
  'view-transition-name': (v: any) => /^(?:none|[a-z_][\w-]*)$/.test(v), 'anchor-name': (v: any) => /^(?:none|--[\w-]+)$/.test(v),
  isolation: (v: any) => ['auto', 'isolate'].includes(v), 'mix-blend-mode': (v: any) => ['normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'difference', 'exclusion'].includes(v),
  'object-position': (v: string) => { const p = v.split(' '), x = ['left', 'right'], y = ['top', 'bottom'], any = (k: string) => k === 'center' || /^(?:0|\d*\.?\d+(?:%|px))$/.test(k);
    return (p.length === 1 && (any(p[0]) || x.includes(p[0]) || y.includes(p[0]))) || (p.length === 2 && (((x.includes(p[0]) || any(p[0])) && (y.includes(p[1]) || any(p[1]))) || (y.includes(p[0]) && (x.includes(p[1]) || p[1] === 'center')))); },
};
// Declarations no target browser supports (CSS.supports is false in all three): a condition on them is false.
export const unsupportedDeclarations: Record<string, any> = { 'grid-template-rows': (v: any) => v === 'masonry', 'grid-template-columns': (v: any) => v === 'masonry', 'line-clamp': (v: any) => /^\d+$/.test(v) };
// selector() arguments every target browser supports.
export const supportedSelectors: string[] = [':has(a)', ':focus-visible', ':is(a)', ':where(a)', ':not(a, b)', ':focus-within', '::backdrop', ':user-invalid'];
// The pseudo-classes and pseudo-elements every target browser supports (checklist C1): a selector() made of them and of
// simple selectors and combinators is supported.
const knownPseudo = new Set(['has', 'is', 'where', 'not', 'focus-visible', 'focus-within', 'focus', 'hover', 'active', 'user-valid', 'user-invalid', 'nth-child', 'nth-last-child', 'nth-of-type', 'nth-last-of-type', 'first-child', 'last-child', 'only-child', 'first-of-type', 'last-of-type', 'empty', 'checked', 'disabled', 'enabled', 'placeholder-shown', 'popover-open', 'modal', 'dir', 'lang', 'root', 'target', 'link', 'visited', 'any-link', 'required', 'optional', 'read-only', 'read-write', 'default', 'indeterminate', 'valid', 'invalid', 'before', 'after', 'marker', 'backdrop', 'placeholder', 'file-selector-button', 'selection', 'first-line', 'first-letter']);
const selectorSupported = (arg: string) => {
  if (supportedSelectors.includes(arg) || arg === '&') return true;
  const names = [...arg.matchAll(/::?([a-z-]+)/g)].map(m => m[1]);
  // Only simple selectors, combinators, nth arguments and the known pseudo names.
  const rest = arg.replace(/::?[a-z-]+/g, '').replace(/[\s>+~(),*.#\[\]="'\w-]/g, '');
  return names.length > 0 && !rest && names.every(n => knownPseudo.has(n)) ? true : undefined;
};

// The condition's text → true, false or undefined (not decided).
// F110: "and(", "or(" or "not(" (the keyword with no space before the parenthesis) is a function token, so the whole
// condition is invalid and its rules never apply (measured in Chromium, Firefox and WebKit). The arguments of selector(),
// font-tech() and font-format() are not read (:not( there is the pseudo-class). The keyword written, or null.
export function supportsFunctionToken(text: string): string | null {
  let s = String(text), prev;
  do { prev = s; s = s.replace(/\b(?:selector|font-tech|font-format)\((?:[^()]|\([^()]*\))*\)/gi, ' x '); } while (s !== prev);
  return /(?<![\w:-])(and|or|not)\(/i.exec(s)?.[0] ?? null;
}
export function supportsCondition(text: string): any {
  let i = 0;
  const s = String(text).trim();
  const ws = () => { while (/\s/.test(s[i] ?? '')) i++; };
  const fail = () => { throw new Error('undecided'); };
  // The text inside the parentheses that start at i (i is just past '('); leaves i past the matching ')'.
  const group = () => { const start = i; let depth = 1; while (i < s.length && depth) { if (s[i] === '(') depth++; else if (s[i] === ')') depth--; i++; } if (depth) fail(); return s.slice(start, i - 1); };
  const word = (w: string) => { ws(); if (s.slice(i, i + w.length).toLowerCase() === w && !/[a-z0-9-]/i.test(s[i + w.length] ?? '') && /\s/.test(s[i + w.length] ?? '')) { i += w.length; return true; } return false; };
  const inParens = (): any => {
    ws();
    if (s.slice(i, i + 9).toLowerCase() === 'selector(') { i += 9; const arg = group().trim().toLowerCase().replace(/\s+/g, ' '); return selectorSupported(arg); }
    if (s[i] !== '(') fail();
    i++;
    const inner = group().trim();
    // A nested condition, or a declaration.
    if (/^\s*(?:not\b|\(|selector\()/i.test(inner)) return supportsCondition(inner);
    const m = /^([a-z-]+)\s*:\s*(.+)$/is.exec(inner);
    if (!m) return undefined;
    const property = m[1].toLowerCase(), v = m[2].trim().toLowerCase().replace(/\s+/g, ' ');
    if (unsupportedDeclarations[property]?.(v)) return false;
    const test = supportedDeclarations[property];
    return test && test(v) ? true : undefined;
  };
  try {
    ws();
    let result;
    if (word('not')) { const v: boolean | undefined = inParens(); result = v === undefined ? undefined : !v; }
    else {
      result = inParens();
      let op = null;
      for (;;) {
        ws(); if (i >= s.length) break;
        const next = word('and') ? 'and' : word('or') ? 'or' : fail();
        if (op && op !== next) fail();
        op = next;
        const v: boolean | undefined = inParens();
        // Three-valued: and is false if either is false, true if both are true; or is true if either is true.
        result = op === 'and' ? (result === false || v === false ? false : result && v ? true : undefined)
          : (result === true || v === true ? true : result === false && v === false ? false : undefined);
      }
    }
    ws();
    if (i < s.length) fail();
    return result;
  } catch { return undefined; }
}
