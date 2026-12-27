// Font contracts for text boxes whose size bounds were derived from a font
// (see `/text`). The core never measures text: it checks that the computed
// CSS uses exactly the declared font settings, and reports how much of a
// declared text domain fits at a counterexample. Pure and framework-free.
import {q, cmp} from './linear.ts';
import {fontShorthand} from './css.ts';
import type {Styles} from './types.ts';
import type { Rational } from './linear.ts';
import type { BoxContract, TextMeasure } from './types.ts';

// ascent / descent: the font's ascent and descent in px as Chromium rounds them (what /text derives as baseline), for
// the strut of a line box that holds no text (an inline iframe alone in its block).
const fontKeys = new Set(['family', 'size', 'lineHeight', 'weight', 'style', 'letterSpacing', 'stack', 'ua', 'ascent', 'descent']);
const metricKeys = new Set(['linesBound', 'kind', 'text', 'width', 'characters', 'maxLength', 'perCharacter', 'pairAdjustment', 'bounds', 'widest', 'font', 'allowance', 'minContent', 'overflowWrap', 'wordBreak', 'profile', 'lang', 'spacedProfile', 'inline', 'baseline', 'lineWidth', 'inlineEdges', 'inlineWeights', 'inlineAtomics', 'inlineAtomicPositions', 'engines', 'kerning']);
export const languageTag: RegExp = /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/;
// Languages whose break opportunities were compared with Chromium (e2e). Chinese differs (e.g. !〜).
// he: Hebrew letters break at spaces only (measured against Chromium with right-to-left text).
export const breakingLanguages: Set<string> = new Set(['en', 'ja', 'ko', 'he']);
export const breaksModeled = (lang: string): boolean => breakingLanguages.has(lang.toLowerCase().split('-')[0]) && !/^(?:ja|ko|en)-(?:hans|hant)/i.test(lang);
const finite = (value: unknown, min: number, max: number) => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;

export function validateFontContract(font: any): void {
  if (!font || typeof font !== 'object' || Object.keys(font).some(key => !fontKeys.has(key))) throw new Error('Invalid font contract');
  if (typeof font.family !== 'string' || !font.family.trim() || font.family.length > 256) throw new Error('Invalid font family');
  if (!finite(font.size, 1, 4096) || (font.lineHeight !== undefined && !finite(font.lineHeight, 0, 1_000_000)) || (font.weight !== undefined && !finite(font.weight, 1, 1000))) throw new Error('Invalid font metrics contract');
  if (font.stack !== undefined && (typeof font.stack !== 'string' || !font.stack.trim() || font.stack.length > 4096)) throw new Error('Invalid font stack');
  if (font.ua !== undefined && !(Array.isArray(font.ua) && font.ua.length && new Set(font.ua).size === font.ua.length && font.ua.every((v: unknown) => v === 'family' || v === 'size'))) throw new Error('Invalid font ua');
  if (font.style !== undefined && font.style !== 'normal') throw new Error('Only normal font-style is modeled');
  if (['ascent', 'descent'].some(key => font[key] !== undefined && !(Number.isSafeInteger(font[key]) && font[key] >= 0 && font[key] <= 100_000)) || (font.ascent === undefined) !== (font.descent === undefined)) throw new Error('Invalid font ascent/descent (whole px, both or neither)');
  if (font.letterSpacing !== undefined && !(typeof font.letterSpacing === 'number' && Number.isFinite(font.letterSpacing) && Math.abs(font.letterSpacing) <= 100)) throw new Error('Invalid font letterSpacing');
}

export function validateTextMetrics(metrics: any): void {
  if (!metrics || typeof metrics !== 'object' || Object.keys(metrics).some(key => !metricKeys.has(key)) || !['content', 'domain', 'lines'].includes(metrics.kind)) throw new Error('Invalid text metrics');
  if (metrics.lang !== undefined && (typeof metrics.lang !== 'string' || !languageTag.test(metrics.lang))) throw new Error('Invalid text metrics lang');
  // wordBreak: the lines were broken under word-break: break-all (only wrapping lines are measured with it).
  if (metrics.wordBreak !== undefined && !(metrics.kind === 'lines' && metrics.wordBreak === 'break-all')) throw new Error('Invalid text metrics wordBreak');
  // kerning: whether any pair of wrapping text kerns (then its contract has an edgeContract for element edges).
  if (metrics.kerning !== undefined && !(metrics.kind === 'lines' && typeof metrics.kerning === 'boolean')) throw new Error('Invalid text metrics kerning');
  // linesBound: lines: N measured over a character domain (adapter-core/src/lines-bound.mjs), proven from a width.
  if (metrics.linesBound !== undefined && !(metrics.kind === 'domain' && metrics.linesBound && Object.keys(metrics.linesBound).every(k => ['lines', 'provenFrom', 'fits'].includes(k)) && (metrics.linesBound.fits === undefined || (Number.isSafeInteger(metrics.linesBound.fits) && metrics.linesBound.fits >= 1 && metrics.linesBound.fits < (metrics.bounds?.length ?? 0))) && Number.isSafeInteger(metrics.linesBound.lines) && metrics.linesBound.lines >= 2 && finite(metrics.linesBound.provenFrom, 0, 1_000_000))) throw new Error('Invalid text metrics linesBound');
  if (metrics.kind === 'lines') {
    const {profile} = metrics;
    if (!['normal', 'anywhere', 'break-word'].includes(metrics.overflowWrap) || !Array.isArray(profile) || !profile.length || profile.length > 256) throw new Error('Invalid text line profile');
    for (let i = 0; i < profile.length; i++) {
      const entry = profile[i];
      // lines: null marks widths where the count depends on text-spacing-trim, kerning at a line end or the language (Unknown).
      if (!entry || Object.keys(entry).some(key => !['atLeastInlineSize', 'lines'].includes(key)) || !finite(entry.atLeastInlineSize, 0, 1_000_000) || (entry.lines !== null && (!Number.isSafeInteger(entry.lines) || entry.lines < 1))
        || (i && entry.atLeastInlineSize <= profile[i - 1].atLeastInlineSize)) throw new Error('A text line profile must have increasing widths');
    }
    const known = profile.filter(entry => entry.lines !== null);
    if (profile.at(-1).lines === null || known.some((entry, i) => i && entry.lines >= known[i - 1].lines)) throw new Error('A text line profile must have decreasing line counts and end with a known count');
  }
  // baseline: the rounded ascent and descent at the text's size; optionally the font's units (unitsPerEm, ascender,
  // descender) and the weights its file serves, from which a strut in another size of the family is derived.
  const units = (b: any) => ['unitsPerEm', 'ascender', 'descender', 'weights'].every(k => b[k] === undefined) || (Number.isSafeInteger(b.unitsPerEm) && b.unitsPerEm >= 16 && b.unitsPerEm <= 16384
    && ['ascender', 'descender'].every(k => Number.isSafeInteger(b[k]) && b[k] >= 0 && b[k] <= 65535) && Array.isArray(b.weights) && b.weights.length === 2 && b.weights.every((w: {}) => finite(w, 1, 1000)) && b.weights[0] <= b.weights[1]);
  if (metrics.baseline !== undefined && (!metrics.baseline || Object.keys(metrics.baseline).some(k => !['ascent', 'descent', 'unitsPerEm', 'ascender', 'descender', 'weights', 'spaceAdvance'].includes(k)) || !['ascent', 'descent'].every(k => Number.isSafeInteger(metrics.baseline[k]) && metrics.baseline[k] >= 0) || !units(metrics.baseline)
    || (metrics.baseline.spaceAdvance !== undefined && (metrics.baseline.unitsPerEm === undefined || !Number.isSafeInteger(metrics.baseline.spaceAdvance) || !finite(metrics.baseline.spaceAdvance, 0, 65535))))) throw new Error('Invalid text baseline metrics');
  if (metrics.inlineEdges !== undefined && !(['content', 'lines'].includes(metrics.kind) && metrics.inline && typeof metrics.inlineEdges === 'object' && Object.entries(metrics.inlineEdges).every(([k, e]) => k in metrics.inline && Array.isArray(e) && e.length === 4 && e.every(n => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 10_000)))) throw new Error('Invalid inline edges');
  if (metrics.inlineWeights !== undefined && !(['content', 'lines'].includes(metrics.kind) && metrics.inline && typeof metrics.inlineWeights === 'object' && Object.entries(metrics.inlineWeights).every(([k, w]) => k in metrics.inline && finite(w, 1, 1000)))) throw new Error('Invalid inline weights');
  if (metrics.inlineAtomics !== undefined && !(['content', 'lines'].includes(metrics.kind) && metrics.inline && typeof metrics.inlineAtomics === 'object' && Object.entries(metrics.inlineAtomics).every(([k, a]) => k in metrics.inline && Array.isArray(a) && a.length === 2 && a.every(n => finite(n, 0, 10_000))))) throw new Error('Invalid inline atomic boxes');
  if (metrics.inlineAtomicPositions !== undefined) {
    const positions = metrics.inlineAtomicPositions;
    if (!positions || typeof positions !== 'object' || Array.isArray(positions) || !metrics.inlineAtomics
      || Object.keys(positions).length !== Object.keys(metrics.inlineAtomics).length
      || Object.entries(positions).some(([selector, at]) => !Object.hasOwn(metrics.inlineAtomics, selector) || !Number.isSafeInteger(at) || !finite(at, 0, 1_000_000))
      || new Set(Object.values(positions)).size !== Object.keys(positions).length) throw new Error('Invalid inline atomic positions');
  }
  // engines: the widths another browser engine lays the text out at (firefox: one line {width, bound}, a character
  // domain {bounds}), used under that ua (contractForEngine).
  if (metrics.engines !== undefined) {
    const firefox = metrics.engines?.firefox, size = (n: number) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1_000_000;
    const ok = metrics.engines && typeof metrics.engines === 'object' && Object.keys(metrics.engines).every(k => k === 'firefox') && firefox && typeof firefox === 'object'
      && (metrics.kind === 'content' ? !metrics.inline && Object.keys(firefox).every(k => ['width', 'bound'].includes(k)) && size(firefox.width) && size(firefox.bound) && firefox.width <= firefox.bound
        : metrics.kind === 'domain' && Object.keys(firefox).every(k => k === 'bounds') && Array.isArray(firefox.bounds) && Array.isArray(metrics.bounds) && firefox.bounds.length === metrics.bounds.length && firefox.bounds.every((b: number, n: number) => size(b) && b >= metrics.bounds[n] && (!n || b >= firefox.bounds[n - 1])));
    if (!ok) throw new Error('Invalid text metrics engines');
  }
  // lineWidth (checklist D3): the width range of the one line of content text, for text-align.
  if (metrics.lineWidth !== undefined && !(metrics.kind === 'content' && Array.isArray(metrics.lineWidth) && metrics.lineWidth.length === 2 && metrics.lineWidth.every((n: number) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1_000_000) && metrics.lineWidth[0] <= metrics.lineWidth[1])) throw new Error('Invalid text line width');
  if (metrics.inline !== undefined) {
    const pair = (v: number[]) => Array.isArray(v) && v.length === 2 && v.every(n => finite(n, -1_000_000, 1_000_000)) && v[0] <= v[1];
    const box = (b: any) => b && Object.keys(b).every(k => ['start', 'end', 'top', 'bottom'].includes(k)) && ['start', 'end', 'top', 'bottom'].every(k => pair(b[k]));
    // lines: per width interval [atLeastInlineSize, below) the bounds on one line, or split across lines.
    const step = (b: any, i: number, all: any) => b && finite(b.atLeastInlineSize, 0, 1_000_000) && (b.below === null ? i === all.length - 1 : finite(b.below, b.atLeastInlineSize, 1_000_000) && i < all.length - 1 && all[i + 1].atLeastInlineSize >= b.below - 1e-9)
      && (b.split === true ? Object.keys(b).every(k => ['atLeastInlineSize', 'below', 'split'].includes(k)) : Number.isSafeInteger(b.line) && b.line >= 0 && (b.lines === undefined || (Number.isSafeInteger(b.lines) && b.lines > b.line)) && (b.lineWidth === undefined || pair(b.lineWidth)) && (b.alignBelow === undefined || (b.below !== null && finite(b.alignBelow, b.atLeastInlineSize, b.below))) && box(Object.fromEntries(Object.entries(b).filter(([k]) => !['atLeastInlineSize', 'below', 'line', 'lines', 'lineWidth', 'alignBelow'].includes(k)))));
    if (!['content', 'lines'].includes(metrics.kind) || !metrics.inline || typeof metrics.inline !== 'object' || Array.isArray(metrics.inline) || Object.keys(metrics.inline).length > 32
      || Object.values(metrics.inline).some(b => metrics.kind === 'content' ? !box(b) : !(Array.isArray(b) && b.length && b.length <= 257 && b[0].atLeastInlineSize === 0 && b.every(step)))) throw new Error('Invalid inline bounds');
  }
  if (metrics.kind === 'domain') {
    const {bounds, maxLength} = metrics;
    if (!Number.isSafeInteger(maxLength) || maxLength < 1 || !Array.isArray(bounds) || bounds.length !== maxLength + 1 || bounds[0] !== 0) throw new Error('Invalid text domain bounds');
    for (let i = 1; i < bounds.length; i++) if (!finite(bounds[i], bounds[i - 1], 1_000_000)) throw new Error('Text domain bounds must be finite and non-decreasing');
  }
}

const family = (value: string) => value.split(',')[0].trim().replace(/^(['"])(.*)\1$/, '$2').toLowerCase();
// A font-family list as names to compare: without case and quotes, but a quoted generic name ("monospace") is a family's.
const generic = /^(?:serif|sans-serif|monospace|cursive|fantasy|system-ui|math|fangsong|emoji|ui-(?:serif|sans-serif|monospace|rounded)|-webkit-[\w-]+|-apple-system|blinkmacsystemfont)$/i;
const familyList = (value: string) => (value.match(/(?:"[^"]*"|'[^']*'|[^,"'])+/g) ?? []).map(name => {
  const quoted = /^(['"])(.*)\1$/.exec(name.trim());
  return (quoted ? generic.test(quoted[2]) ? `"${quoted[2]}"` : quoted[2] : name.trim()).toLowerCase().replace(/\s+/g, ' ');
}).join();
const pxValue = (value: string) => { const m = /^(\d+(?:\.\d+)?)px$/.exec(value); return m ? Number(m[1]) : undefined; };
const weightValue = (value: string) => value === 'normal' ? 400 : value === 'bold' ? 700 : /^\d+(?:\.\d+)?$/.test(value) ? Number(value) : undefined;

/**
 * The computed font of `style` must equal the contract. Returns a reason when
 * the derived metrics cannot apply (the caller reports Unknown), else null.
 */
export function textFontMismatch(style: Styles, font: any, defaultFontSize: any, tag?: string): string | null {
  // A form control's UA font values are fixed for the control (they follow neither its parent nor the viewport); the
  // UA size of another element (a heading, small) is relative to its parent's.
  const uaValue = (key: 'family' | 'size') => Boolean(font.ua?.includes(key)) && ['button', 'input', 'select', 'textarea'].includes(tag!);
  const uaFamily = uaValue('family'), uaSize = uaValue('size');
  for (const key of ['font-family', 'font-size', 'line-height', 'font-weight', 'font-style', 'font-stretch', 'font-variant']) {
    if (style[key] === fontShorthand) return 'The font shorthand is not modeled; use font-family/font-size/line-height/font-weight longhands';
  }
  if (uaFamily ? style['font-family'] !== 'ua-control' : font.ua?.includes('family')) return `font-family ${style['font-family']} is not the control font of the browser its width was measured in`;
  if (uaSize ? style['font-size'] !== 'ua' : font.ua?.includes('size')) return `font-size ${style['font-size']} is not a form control's size in the browser its width was measured in`;
  if (!uaFamily && style['font-family'] === 'ua-control') return 'a form control keeps the user-agent control font (Arial, or monospace in a textarea), not the page font; set font: inherit (or font-family) on it';
  if (style['font-family'] === 'ua-default') return 'font-family is the user-agent default; declare the measured family';
  if (!uaFamily && family(style['font-family']) !== font.family.trim().toLowerCase()) return `font-family ${style['font-family']} differs from the measured family ${font.family}; fallback fonts are not modeled`;
  if (!uaFamily && font.stack !== undefined && familyList(style['font-family']) !== familyList(font.stack)) return `font-family ${style['font-family']} differs from the measured list ${font.stack}`;
  // medium: the user's default font size, which the analysis assumes (defaultFontSize).
  const size = uaSize ? font.size : pxValue(style['font-size']) ?? (style['font-size'] === 'medium' && defaultFontSize ? defaultFontSize : undefined);
  if (size === undefined) return `font-size ${style['font-size']} must be a px length`;
  if (size !== font.size) return `font-size ${style['font-size']} differs from the measured ${font.size}px`;
  // (A contract without a line height gives widths only, which do not depend on it.)
  if (font.lineHeight !== undefined) {
    const lineHeight = pxValue(style['line-height']) ?? (/^\d+(?:\.\d+)?$/.test(style['line-height']) ? Number(style['line-height']) * size : undefined);
    if (lineHeight === undefined) return `line-height ${style['line-height']} must be a px length or a number; normal depends on font and platform metrics`;
    if (Math.abs(lineHeight - font.lineHeight) > 1e-9) return `line-height ${style['line-height']} differs from the measured ${font.lineHeight}px`;
  }
  const weight = weightValue(style['font-weight']);
  if (weight === undefined) return `font-weight ${style['font-weight']} must be absolute`;
  if (weight !== (font.weight ?? 400)) return `font-weight ${weight} differs from the measured ${font.weight ?? 400}`;
  if (style['font-style'] !== (font.style ?? 'normal')) return `font-style ${style['font-style']} differs from the measured ${font.style ?? 'normal'}`;
  if (style['font-stretch'] !== 'normal' || style['font-variant'] !== 'normal') return 'font-stretch and font-variant must be normal';
  if (style['text-transform'] !== 'none') return `text-transform ${style['text-transform']} changes the measured characters`;
  if (!['normal', '0', '0px'].includes(style['word-spacing'])) return 'word-spacing must be normal';
  // letter-spacing: the measured spacing (font.letterSpacing, px) must be the computed one.
  const spacing = ['normal', '0', '0px'].includes(style['letter-spacing']) ? 0 : /^-?\d+(?:\.\d{1,20})?px$/.test(style['letter-spacing']) ? Number(style['letter-spacing'].slice(0, -2)) : null;
  if (spacing === null) return `letter-spacing ${style['letter-spacing']} must resolve to px (an em value needs a px font-size)`;
  if (Math.abs(spacing - (font.letterSpacing ?? 0)) > 1e-6) return `letter-spacing ${style['letter-spacing']} differs from the measured ${font.letterSpacing ?? 0}px`;
  return null;
}

/**
 * The strut of a block container (CSS 2.2 §10.8.1: its first available font at its line-height) from the baseline
 * metrics of a text contract in the same family: {ascent, descent, lineHeight, size, weight, exact}, or {reason} where it is
 * not known. The recorded metrics must hold for the container's weight (baseline.weights: a variable font's wght
 * axis, only its default instance where MVAR varies the typo ascender or descender, or the one static weight); at the
 * text's own size the ascent and descent are the text's (exact: rounded the same way), at
 * another size they are derived from the font's units and rounded as Chromium does.
 */
export function strutFromText(style: Styles, contract: BoxContract | null | undefined, defaultFontSize: any): any {
  const b = contract?.textMetrics?.baseline, font = contract?.font;
  if (!b || !font) return {reason: 'no text measured with a font file sets the box\'s baseline'};
  for (const key of ['font-family', 'font-size', 'line-height', 'font-weight', 'font-style']) if (style[key] === fontShorthand) return {reason: 'the font shorthand is not modeled'};
  if (['ua-control', 'ua-default'].includes(style['font-family']) || family(String(style['font-family'])) !== font.family.trim().toLowerCase()) return {reason: `its font-family ${style['font-family']} is not the measured ${font.family}`};
  const size = pxValue(String(style['font-size'])) ?? (style['font-size'] === 'medium' && defaultFontSize ? defaultFontSize : undefined);
  if (size === undefined) return {reason: `its font-size ${style['font-size']} is not a px length`};
  const lh = String(style['line-height']), lineHeight = pxValue(lh) ?? (/^\d+(?:\.\d+)?$/.test(lh) ? Number(lh) * size : undefined);
  if (lineHeight === undefined) return {reason: `its line-height ${lh} is not a px length or a number (normal depends on the font's line gap)`};
  const weight = weightValue(String(style['font-weight']));
  const [low, high] = b.weights ?? [font.weight ?? 400, font.weight ?? 400];
  if (weight === undefined || weight < low || weight > high) return {reason: `its font-weight ${style['font-weight']} is not one the recorded font metrics hold for (${low === high ? low : `${low}–${high}`})`};
  if (style['font-style'] !== 'normal' || (style['font-stretch'] ?? 'normal') !== 'normal' || (style['font-variant'] ?? 'normal') !== 'normal') return {reason: 'its font-style, font-stretch and font-variant must be normal'};
  if (size === font.size) return {ascent: b.ascent, descent: b.descent, lineHeight, size, weight, exact: true};
  if (b.unitsPerEm === undefined) return {reason: `its font-size ${size}px differs from the measured ${font.size}px, and the contract has no font units`};
  return {ascent: Math.round(b.ascender! / b.unitsPerEm * size), descent: Math.round(b.descender! / b.unitsPerEm * size), lineHeight, size, weight, exact: false};
}

/**
 * Text measured for Chromium, laid out by another engine (the ua option): Firefox and WebKit break lines differently
 * (UAX #14, CJK punctuation), keep a closing CJK punctuation mark full width at a line end where Chromium trims it
 * (text-spacing-trim), and shape spacing and right-to-left text differently (measured with tools/css-baseline.mjs and the
 * layout e2e in each browser). Returns a reason (the caller reports Unknown), or null where the shaped advance is the
 * same in every browser (one line of left-to-right text without spacing).
 */
const rightToLeft = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/u;
const cjkPunctuation = /[\u3000-\u303F\uFF01-\uFF0F\uFF1A-\uFF20\uFF3B-\uFF40\uFF5B-\uFF65\u30FB]/u;
export function textBrowserMismatch(engine: string | undefined, style: Styles, contract: any): string | null {
  if (!engine || engine === 'chromium') return null;
  const metrics = contract.textMetrics, text = metrics?.text ?? '';
  const about = `text is modeled as Chromium lays it out; ${engine} differs`;
  if (metrics?.kind === 'lines') return `${about} in line breaking (UAX #14, CJK punctuation), so the line count is not known for ${engine}`;
  if (metrics?.inline) return `${about} in where inline elements fall on the line (inline bounds are measured in Chromium)`;
  if ((contract.font?.letterSpacing ?? 0) !== 0 || (contract.font?.wordSpacing ?? 0) !== 0) return `${about} in letter and word spacing`;
  if (style.direction === 'rtl' || rightToLeft.test(text)) return `${about} in shaping right-to-left text`;
  if (cjkPunctuation.test(text)) return `${about} at CJK punctuation (Chromium trims a closing mark at a line end, text-spacing-trim)`;
  // Firefox rounds each glyph's advance (whole font units, then 1/60 px app units): a long line can be wider than the
  // Chromium bound. contractForEngine has put the Firefox width in place when the contract has it.
  if (engine === 'firefox' && metrics && !metrics.engines?.firefox) return `${about} in glyph advances (rounded to whole font units and 1/60 px), and this contract has no Firefox width${/[\u2E80-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF\uFF00-\uFFEF]/u.test(text + (metrics.characters ?? '')) ? ' (CJK text: its Firefox shaping is not modeled)' : ' (resolve it again with this version)'}`;
  return null;
}

/** The wrapping a contract's widths were measured under must be the computed one. Returns a reason, or null. */
export function wrappingMismatch(style: Styles, wrapping: { whiteSpace: string; overflowWrap: string }): string | null {
  if (style['white-space'] !== wrapping.whiteSpace) return `white-space ${style['white-space']} differs from the ${wrapping.whiteSpace} its width was measured under`;
  if (style['overflow-wrap'] !== wrapping.overflowWrap) return `overflow-wrap ${style['overflow-wrap']} differs from the ${wrapping.overflowWrap} its width was measured under`;
  return null;
}

/**
 * A line profile was measured for one white-space/overflow-wrap pair and must
 * be the box's block contract (line count × line height). Returns a reason.
 */
export function textLinesMismatch(style: Styles, contract: any): string | null {
  const metrics = contract.textMetrics;
  if (style['white-space'] !== 'normal') return `white-space ${style['white-space']} differs from the measured normal line breaking`;
  // Unmeasured lang: the element's declared language must use the modeled break rules.
  if (metrics.lang === undefined && style.$lang && style.$lang !== '<dynamic>' && !breaksModeled(style.$lang)) return `lang ${style.$lang}: line breaking is modeled for ${[...breakingLanguages].join(', ')}`;
  if (metrics.lang === undefined && style.$lang === '<dynamic>') return 'lang is dynamic; line breaking depends on the language';
  if (style['overflow-wrap'] !== metrics.overflowWrap) return `overflow-wrap ${style['overflow-wrap']} differs from the measured ${metrics.overflowWrap}`;
  const heights = contract.intrinsicBlockSize;
  if (!Array.isArray(heights) || heights.length !== metrics.profile.length || heights.some((entry, i) => entry.atLeastInlineSize !== metrics.profile[i].atLeastInlineSize || (metrics.profile[i].lines === null ? entry.blockSize !== null : entry.blockSize === null || Math.abs(entry.blockSize - metrics.profile[i].lines * contract.font.lineHeight) > 1e-9))) return 'intrinsicBlockSize must be the line profile times the line height';
  return null;
}

/**
 * Metrics measured for one content language apply where the element's
 * language (the inherited lang attribute) is that tag, compared without case.
 */
export function textLangMismatch(lang: string, measured: string | undefined): string | null {
  if (measured === undefined) return null;
  if (lang === '<dynamic>') return `lang is dynamic; the text was measured for ${measured}`;
  if (!lang) return `lang is not declared on the element or an ancestor; the text was measured for ${measured}`;
  return lang.toLowerCase() === measured.toLowerCase() ? null : `lang ${lang} differs from the measured ${measured}`;
}

/** Line boxes of `lineHeight` that fit `offered` (an exact rational), at most `limit`. */
export function fittingLines(lineHeight: number, offered: Rational, limit: number): number {
  let n = 0;
  while (n < limit && cmp(q(lineHeight * (n + 1)), offered) <= 0) n++;
  return n;
}

/** Largest domain length whose bound fits `offered` (an exact rational). */
export function fittingLength(metrics: TextMeasure, offered: Rational): number {
  let n = 0;
  for (let i = 1; i < metrics.bounds!.length; i++) if (cmp(q(metrics.bounds![i]), offered) <= 0) n = i;
  return n;
}

/**
 * The contract as the ua's engine lays the text out: under Firefox, a measured contract's Firefox width replaces the
 * Chromium bound (textMetrics.engines.firefox, docs/adr/0010). Other engines and contracts are returned unchanged.
 */
export function contractForEngine(contract: BoxContract | null | undefined, engine: string | undefined): unknown {
  if (!contract || typeof contract !== 'object' || engine !== 'firefox') return contract;
  if (Array.isArray(contract.textRuns)) return {...contract, textRuns: contract.textRuns.map((run: any) => contractForEngine(run, engine))};
  const metrics = contract.textMetrics, firefox = metrics?.engines?.firefox;
  // A lines: N bound: its proof needs only the c characters any string of c fits in (linesBound.fits), so under Firefox
  // it holds from Firefox's bound of c characters (measured: 1800 strings per case within N lines there). Its errors
  // count Chromium's line breaks of the witness strings, which Firefox may set on fewer lines near the edge (measured):
  // Unknown below. Without Firefox bounds, Unknown at every width.
  if (metrics?.linesBound) {
    const {lines, fits} = metrics.linesBound, lineHeight = contract.font?.lineHeight;
    if (!firefox?.bounds || fits === undefined || !lineHeight) return {...contract, intrinsicBlockSize: [{atLeastInlineSize: 0, blockSize: null}]};
    return {...contract, minInlineSize: firefox.bounds[1], maxInlineSize: firefox.bounds.at(-1), textMetrics: {...metrics, bounds: firefox.bounds, linesBound: {...metrics.linesBound, provenFrom: firefox.bounds[fits]}},
      intrinsicBlockSize: [{atLeastInlineSize: 0, blockSize: null}, {atLeastInlineSize: firefox.bounds[fits], blockSize: lines * lineHeight}]};
  }
  if (!firefox) return contract;
  // (engines stays: textBrowserMismatch reads it.)
  if (metrics.kind === 'domain') {
    const width = firefox.bounds.at(-1);
    return {...contract, minInlineSize: width, ...(contract.maxInlineSize !== undefined ? {maxInlineSize: width} : {}), textMetrics: {...metrics, bounds: firefox.bounds}};
  }
  return {...contract, minInlineSize: firefox.bound, ...(contract.maxInlineSize !== undefined ? {maxInlineSize: firefox.bound} : {}), textMetrics: {...metrics, width: firefox.width}};
}

// The weights an @font-face font-weight descriptor gives its face ([min, max]), or null where it cannot be read. With
// none (or auto) a browser takes a variable font's wght axis (measured: the same widths as font-weight: 100 900 in
// Chromium, Firefox and WebKit) and a static file as weight 400 (Firefox synthesizes bold on a bold file declared so).
const faceWeight = (raw: any, font: any) => {
  const v = raw === undefined ? 'auto' : String(raw).trim().toLowerCase();
  if (v === 'auto') return font.wght ?? [400, 400];
  const one = (w: string) => w === 'normal' ? 400 : w === 'bold' ? 700 : /^\d+(?:\.\d+)?$/.test(w) && Number(w) >= 1 && Number(w) <= 1000 ? Number(w) : null;
  const parts = v.split(/\s+/).map(one);
  if (!parts.length || parts.length > 2 || parts.includes(null)) return null;
  return [Math.min(...(parts as any)), Math.max(...(parts as any))];
};
// An @font-face unicode-range as code point ranges, or null where it cannot be read.
const faceRanges = (raw: string | undefined) => {
  if (raw === undefined) return [[0, 0x10ffff]];
  const out = [];
  for (const item of String(raw).split(',').map(s => s.trim())) {
    const m = /^u\+([0-9a-f?]{1,6})(?:-([0-9a-f]{1,6}))?$/i.exec(item);
    if (!m || (m[2] !== undefined && m[1].includes('?')) || (m[1].includes('?') && !/^[0-9a-f]*\?+$/i.test(m[1]))) return null;
    const lo = parseInt(m[1].replace(/\?/g, '0'), 16), hi = m[2] !== undefined ? parseInt(m[2], 16) : parseInt(m[1].replace(/\?/g, 'f'), 16);
    if (lo > hi) return null;
    out.push([lo, hi]);
  }
  return out;
};

/**
 * Text measured from a font file in a family the page declares with @font-face is drawn with the face the browser
 * picks by the descriptors: for each weight the text is measured at, exactly one face in normal style must serve it
 * (its font-weight range holds the weight: then no glyph is synthesized and a variable font's wght is the weight) and
 * its unicode-range must hold every character (else that character falls back to the next family). Returns a reason
 * where this is not so (the caller reports Unknown), else null. A family with no @font-face (a local font named by the
 * caller) is not checked here.
 */
export function fontFaceMismatch(faces: any, metrics: any): string | null {
  const font = metrics?.font;
  if (!font?.family) return null;
  const family = font.family.trim().toLowerCase(), declared = (faces ?? []).filter((face: any) => face.family.trim().toLowerCase() === family);
  if (!declared.length) return null;
  // Initial values of the descriptors that change the face picked or how it is drawn: a face stretched (browsers match
  // font-stretch before style and weight, and clamp wdth to it), scaled (size-adjust), with other metrics, variations
  // or features is not drawn as measured (measured in Chromium and Firefox).
  const initial: Record<string, any> = {'font-stretch': ['auto', 'normal', '100%'], 'font-width': ['auto', 'normal', '100%'], 'size-adjust': ['100%'], 'ascent-override': ['normal'], 'descent-override': ['normal'], 'line-gap-override': ['normal'], 'font-variation-settings': ['normal'], 'font-feature-settings': ['normal']};
  for (const face of declared) for (const [name, value] of Object.entries(face.drawing ?? {}))
    if (!initial[name].includes(String(value).trim().toLowerCase())) return `an @font-face for ${font.family} has ${name}: ${value}, which changes the face its text is drawn in or how, and is not modeled`;
  if (declared.some((face: any) => face.conditional)) return `an @font-face for ${font.family} applies only under a condition, which decides the face its text is drawn in`;
  // The same face declared twice is one face.
  const distinct = declared.filter((face: any, i: number) => declared.findIndex((other: any) => ['weight', 'style', 'unicodeRange', 'src'].every(k => other[k] === face[k])) === i);
  const parsed = distinct.map((face: any) => ({face, weight: faceWeight(face.weight, font), normal: [undefined, 'normal', 'auto'].includes(face.style?.trim().toLowerCase()), ranges: faceRanges(face.unicodeRange)}));
  const bad = parsed.find((p: any) => !p.weight || !p.ranges);
  if (bad) return `the @font-face for ${font.family} has a ${!bad.weight ? `font-weight ${bad.face.weight}` : `unicode-range ${bad.face.unicodeRange}`} the analysis cannot read, which decides the face its text is drawn in`;
  const text = metrics.text ?? metrics.characters;
  for (const weight of [font.weight ?? 400, ...Object.values(metrics.inlineWeights ?? {})]) {
    const serving = parsed.filter((p: any) => p.normal && p.weight[0] <= weight && weight <= p.weight[1]);
    if (!serving.length) return `no @font-face for ${font.family} declares weight ${weight} in normal style: browsers draw the text in another face or instance, or synthesize it, not as measured`;
    if (serving.length > 1) return `several @font-face rules for ${font.family} serve weight ${weight}: which file draws which character is not modeled`;
    const ranges = serving[0].ranges;
    if (ranges.length === 1 && ranges[0][0] === 0 && ranges[0][1] === 0x10ffff) continue;
    if (typeof text !== 'string') return `the @font-face for ${font.family} has a unicode-range and the text is not known`;
    const outside = [...text].find(c => !ranges.some(([lo, hi]: any) => c.codePointAt(0)! >= lo && c.codePointAt(0)! <= hi));
    if (outside !== undefined) return `U+${outside.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')} is outside the unicode-range of the @font-face for ${font.family}: browsers draw it in the next family`;
  }
  return null;
}
