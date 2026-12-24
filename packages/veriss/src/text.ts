// Font-derived text contracts (build/debug only).
//
// A box contract `{text: {font, content}}` or `{text: {font, characters,
// maxLength}}` is resolved into the core's size contract: `minInlineSize`
// (a sufficient single-line width), `intrinsicBlockSize` (one line box),
// `wrap: 'nowrap'`, plus `font` and `textMetrics` provenance. The core then
// checks the computed CSS font against `font` and proves the geometry.
//
// Measurement uses an injected shaper (the mizchi/font FFI in `text-node.ts`,
// or a test double). Widths are shaped advances; the bound adds the browser
// layout rounding allowance described in `layoutAllowance`.

import {languageTag, breakingLanguages, breaksModeled} from './layout/text-font.ts';
import {breakAllCharacters, breakAllPairs} from './text-break-all.ts';
import type { TextFontSpec } from './layout/types.ts';
import type { BoxContract } from './layout/types.ts';


/** Font settings a text contract was measured with; the core checks the computed CSS against them. */
export interface TextFont { family: string; size: number; lineHeight: number; weight?: number }
export type TextContract =
  | { font: TextFont; content: string; overflowWrap?: 'normal' | 'break-word'; /** content language: measured alone, must equal the element lang */ lang?: string }
  | { font: TextFont; characters: string; maxLength: number; lang?: string };
export interface TextShaper {
  load(data: Uint8Array): number;
  info(handle: number): { unitsPerEm: number; axes: { tag: string; min: number; default: number; max: number }[] };
  shape(handle: number, text: string, size: number, axes: Record<string, number>, language?: string, ligatures?: boolean): unknown;
}
export interface FontEntry { data: Uint8Array; weight?: number; sha256?: string; file?: string }
export interface LineProfile { text: string; width: number; minContent: number; overflowWrap: 'normal' | 'anywhere' | 'break-word'; profile: { atLeastInlineSize: number; lines: number | null }[] }
export interface MeasuredText { text: string; width: number; bound: number }
export interface TextDomainBounds { characters: string; maxLength: number; perCharacter: number; pairAdjustment: number; widest: string; bounds: number[] }
export interface TextMetrics {
  measureText(input: { font: TextFont; text: string; lang?: string }): MeasuredText;
  domainBounds(input: { font: TextFont; characters: string; maxLength: number; lang?: string }): TextDomainBounds;
  /** Line counts of wrapped fixed text over the content width (UAX #14 subset). */
  breakLines(input: { font: TextFont; text: string; overflowWrap?: 'normal' | 'anywhere' | 'break-word'; lang?: string }): LineProfile;
  /** Replace `{text}` box contracts with minInlineSize/intrinsicBlockSize/wrap/font/textMetrics. */
  resolveBoxes<T extends Record<string, object>>(boxes?: T): Record<string, object>;
  resolveOptions<T extends { boxes?: Record<string, object> }>(options: T): T;
}

/** A font file the shaper has parsed, at the axes a weight selects. */
interface LoadedFont { family: string; entry: FontEntry; handle: number; info: any; axes: Record<string, number> }

const UNIT = 64; // Chromium LayoutUnit: 1/64 CSS px
const contentLanguages = ['ja', 'zh-Hans', 'zh-Hant', 'ko'];
const fail = (message: string) => { throw Object.assign(new Error(message), {code: 'U_LAYOUT_TEXT_METRICS'}); };

/**
 * Shaped advances are snapped up to a 1/64 px LayoutUnit, and float error can
 * add one more unit (observed for integral advances). The returned bound is
 * a multiple of 1/64, so it is exact as a decimal with at most 6 digits.
 */
// A domain prices every character at the widest advance; that slack covers per-run snapping.
const domainAllowance = 'ceil to 1/64 px, then + 1/64 px';
export const layoutAllowance: { unit: number; rule: string } = {unit: 1 / UNIT, rule: 'ceil to 1/64 px, then + (2k − 1)/64 px for k script runs'};
// Shaping returns doubles: drop sub-micro-unit float noise before snapping.
const clean = (value: number) => Math.round(value * 1e6) / 1e6;
/** Shaped advance snapped up to 1/64 px plus one 1/64 px unit. */
export const upperBound = (width: number): number => (Math.ceil(clean(width * UNIT)) + 1) / UNIT;
// Firefox lays text out in app units (1/60 CSS px), each glyph's advance rounded to one (half up).
const APP_UNIT = 60;
const appUnits = (px: number) => Math.floor(clean(px * APP_UNIT) + 0.5);
// Firefox's width is modeled where it was checked: not for CJK (Firefox and WebKit set kana in Noto Sans JP up to
// 0.03em narrower than this shaping, measured), right-to-left or Arabic text.
const firefoxModeled = (text: string) => !/[\u0590-\u08FF\u2E80-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF\uFB1D-\uFEFF\uFF00-\uFFEF]/u.test(text);
// Chromium shapes and snaps each script run on its own. Runs follow
// Script_Extensions (ICU scx, as Chromium's ScriptRunIterator): a character
// joins the run while the scripts it can belong to intersect the run's;
// spaces, digits and fullwidth forms belong to any run. Shaping each run on
// its own gives no kerning across runs, as in Chromium, and a string of k runs
// gets k − 1 more units for snapping and k − 1 more for float error.
const cjkPunctuation = /[\u3001-\u3003\u3008-\u3011\u3013-\u301F\u30FB]/u;
function scriptSet(c: string) {
  if (/[A-Za-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u00FF]/u.test(c)) return ['Latn'];
  if (/[\u3400-\u4DBF\u4E00-\u9FFF\u3005\u3007]/u.test(c)) return ['Hani'];
  if (c === '\u30FC') return ['Hira', 'Kana'];
  if (/[\u3041-\u3096\u309D\u309E]/u.test(c)) return ['Hira'];
  if (/[\u30A1-\u30FA\u30FD\u30FE]/u.test(c)) return ['Kana'];
  if (cjkPunctuation.test(c)) return ['Bopo', 'Hang', 'Hani', 'Hira', 'Kana', 'Yiii'];
  return null; // Common without extensions: joins any run
}
/** Script runs as Chromium segments them (Script_Extensions). */
export function scriptSegments(text: string): string[] {
  const segments = [];
  let current = null, piece = '';
  for (const c of text) {
    const set = scriptSet(c);
    if (set && current) {
      const shared: string[] = current.filter((script: string) => set.includes(script));
      if (shared.length) current = shared;
      else { segments.push(piece); piece = ''; current = set; }
    } else if (set) current = set;
    piece += c;
  }
  if (piece) segments.push(piece);
  return segments;
}
export const scriptRuns = (text: string): number => Math.max(scriptSegments(text).length, 1);
const kana = /[\u3041-\u3096\u309D\u309E\u30A1-\u30FA\u30FC-\u30FE]/u;
// Two characters of different script runs that Chromium shapes together (see bridge in createTextMetrics).
const bridged = (x: string | undefined, y: string) => (x === '\u30FC' || y === '\u30FC') && kana.test(x!) && kana.test(y);
// Chromium rounds each right-to-left (Hebrew) word to the layout unit as it lays it out (measured): one more unit a word.
const rightToLeft = /[\u0590-\u05FF]/u;
const rtlWords = (text: string) => (text.match(/[\u05D0-\u05EA]+/gu) ?? []).length;
/**
 * The narrowest box a line whose shaped width is `width` (k script runs) may fit in Chromium where the exact rule below
 * does not apply: less than the shaped width by 1/512 of it and 2k/64 px, floored to the layout unit. Measured in
 * Chromium on Linux and macOS (--font-render-hinting=none, as the layout e2e; the narrowest width at which a line fits,
 * 1/64px steps; Roboto and Noto Sans JP, 10–40px, letter-spacing 0–1.6px, wght 100–700): up to 0.148% under the
 * shaped width, at fractional sizes (16.3px, 13.328125px, …) and at a variable font's interpolated weights (Linux).
 */
export const lowerBound = (width: number, runs: number): number => width > 0 ? Math.max(0, (Math.floor(clean(width * (1 - 1 / 512) * UNIT)) - 2 * runs) / UNIT) : 0;
/**
 * The exact fit rule (where `fontExact` holds). Chromium's line breaker gives a text item the width of its float advance
 * rounded up to the layout unit and lets a line fit one unit over the box (LayoutUnit epsilon): a line of shaped width s
 * (the whole line: measured, not each script run on its own) fits a box of width W, a multiple of 1/64px, iff
 * W ≥ ceil64(s) − 1/64, that is W ≥ floor64(s) where s is not a multiple of 1/64px. Where s is within 1/16 of a layout
 * unit of a multiple g (letter-spacing's float error was up to 0.05 unit), the browser's float advance may lie on either
 * side of g: it fits from g − 1/64 where the advances are exact in binary (`dyadic`: a font of 2^n units per em at a
 * whole px size, letter-spacing a multiple of 1/64px; measured: Roboto fits there on Linux and macOS), else from g on
 * Linux and from g − 1/64 on macOS (Noto Sans JP, 1000 units per em: 16/1000 is not exact). Returns [the width from which
 * it fits, the width below which it does not]. Measured as lowerBound, on every line at whole px sizes in a font's
 * default instance (Roboto at 400, Noto Sans JP at 100 and its kana at 400, letter-spacing −0.5 to 2px; 13,600 lines of
 * a held-out set too) on both platforms.
 */
export const exactFit = (width: number, dyadic = false): [number, number] => {
  if (!(width > 0)) return [0, 0];
  const x = clean(width * UNIT), g = Math.round(x);
  if (Math.abs(x - g) >= 1 / 16) return [Math.floor(x) / UNIT, Math.floor(x) / UNIT];
  return dyadic && x === g ? [(g - 1) / UNIT, (g - 1) / UNIT] : [g / UNIT, (g - 1) / UNIT];
};
export const textBound = (text: string, width: number): number => width ? (Math.ceil(clean(width * UNIT)) + 2 * scriptRuns(text) - 1 + rtlWords(text)) / UNIT : 0;

// Line-breaking classes of the modeled subset, measured in Chromium. Between
// two ASCII characters Chromium uses its own pair table (plus the hyphen-digit
// rule below); otherwise ICU's line breaker. Every ordered pair of the classes
// below, and 100 000 random strings (lang en and ja), were rendered at width 0,
// where every break opportunity becomes a line break, and agree with this
// table. A space always gives a break.
const iterationMarks = new Set([...'々ヽヾゝゞ']), closingBrackets = new Set([...'」』）］】〉》〕']), openings = new Set([...'「『（［【〈《〔']), closings = new Set([...'」』）］】〉》〕、。，．・：；！？〜…‥々ヽヾゝゞ']);
const asciiClasses = [
  ['CP', '!),.:;]}'], ['QU', '"'], ['SYM', '#&*=>~'], ['DOLLAR', '$'], ['PO', '%'], ['APOS', "'"], ['OPA', '([{'], ['PR', '+\\'],
  ['HY', '-'], ['SL', '/'], ['NU', '0123456789'], ['LT', '<'], ['QM', '?'], ['AL', '@ABCDEFGHIJKLMNOPQRSTUVWXYZ^_`abcdefghijklmnopqrstuvwxyz'], ['BAR', '|'],
];
const classNames = [...asciiClasses.map(([name]) => name), 'OP', 'CL', 'ID'];
// breakTable[a][b] === '1': a break opportunity between a character of class a and one of class b.
const breakTable = Object.fromEntries([
  '000000100001000101', '000000100001000000', '000000100001000101', '000000000000000100', '000000100001000101', '000000000000000000',
  '000000000000000000', '000000100001000100', '011011111001011101', '000000000000000101', '000000000000000101', '000000000000000101',
  '001110111011011101', '000000000000000101', '000000100001000101', '000000000000000000', '001110110011010101', '001100110011010101',
].map((row, i) => [classNames[i], Object.fromEntries([...row].map((bit, j) => [classNames[j], bit === '1']))]));
const asciiClass = new Map(asciiClasses.flatMap(([name, members]) => [...members].map(c => [c, name])));
const latin1 = (c: string) => /[\u00B7\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u00FF]/u.test(c);
function lineClass(c: string) {
  if (c === ' ') return 'SP';
  if (asciiClass.has(c)) return asciiClass.get(c);
  if (latin1(c)) return 'AL';
  // U+00B7 MIDDLE DOT (UAX #14 AI, resolved to AL outside East Asian contexts): no break of its own beside letters;
  // breaks only at the spaces around it (checked against Chromium in every class pair).
  if (c === '\u00B7') return 'AL';
  // Hebrew letters (no marks or punctuation): no break inside a word, one at a space (measured).
  if (/[\u05D0-\u05EA]/u.test(c)) return 'AR';
  if (/[\u3400-\u4DBF\u4E00-\u9FFF\u3041-\u3096\u30A1-\u30FA\u30FC]/u.test(c)) return 'ID';
  if (openings.has(c)) return 'OP';
  if (closings.has(c)) return 'CL';
  return null;
}
const ascii = (c: string) => c.charCodeAt(0) < 0x80;
const asciiPunctuation = (c: string) => ascii(c) && /[^A-Za-z0-9 ]/.test(c);
// ICU's numeric rule (UAX #14 LB25) makes $ % + \ next to CJK depend on the
// surrounding digits; ICU treats Latin-1 letters next to ASCII punctuation
// differently from the ASCII table. Both are rejected.
function unmodeledPair(x: string, y: string) {
  const rtlLetter = (c: string) => lineClass(c) === 'AR';
  if (rtlLetter(x) !== rtlLetter(y) && x !== ' ' && y !== ' ') return `${x}${y}: a Hebrew letter next to another class is outside the measured subset`;
  const numeric = (c: string) => '$%+\\'.includes(c);
  if ((numeric(x) && !ascii(y) && y !== ' ') || (numeric(y) && !ascii(x) && x !== ' ')) return `${x}${y}: ${numeric(x) ? x : y} next to a non-ASCII character follows ICU's numeric rule`;
  if ((latin1(x) && asciiPunctuation(y)) || (asciiPunctuation(x) && latin1(y))) return `${x}${y}: a Latin-1 letter next to ASCII punctuation follows ICU, not the ASCII table`;
  return null;
}
/** A break opportunity before chars[i] (0 < i). */
function breakBefore(chars: string[], classes: (string | null | undefined)[], i: number) {
  const a = classes[i - 1], b = classes[i];
  if (b === 'SP') return false;
  if (a === 'SP') return true;
  // Chromium: '-' then a digit breaks only after an ASCII letter or digit (ABCD-1234, not -1).
  if (chars[i - 1] === '-' && b === 'NU') return i >= 2 && /[A-Za-z0-9]/.test(chars[i - 2]);
  if (a === 'AR' && b === 'AR') return false;
  return breakTable[a!][b!];
}
/**
 * Break opportunities of collapsed text (indices i, a break before character
 * i), or a U_LAYOUT_TEXT_METRICS error for characters and pairs outside the model.
 */
export function breakOpportunities(text: string, {wordBreak = 'normal'}: {wordBreak?: string} = {}): number[] {
  if (wordBreak === 'break-all') return breakAllOpportunities(text);
  if (wordBreak !== 'normal') fail(`word-break ${wordBreak} is outside the line-breaking model`);
  const chars = [...text], classes = chars.map(lineClass);
  const bad = chars.findIndex((c, i) => !classes[i]);
  if (bad >= 0) fail(`Line breaking around U+${chars[bad].codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')} is not modeled`);
  for (let i = 1; i < chars.length; i++) { const reason = unmodeledPair(chars[i - 1], chars[i]); if (reason) fail(`Line breaking at ${reason}, which is not modeled`); }
  const out = [];
  for (let i = 1; i < chars.length; i++) if (breakBefore(chars, classes, i)) out.push(i);
  return out;
}
// line-break: strict (CSS Text 3 §5.3) against auto, measured with lang ja and en (e2e/layout-line-break-strict.spec.mjs):
// every ordered pair of the characters of `lineClass` (all ASCII, kana and fullwidth punctuation, representatives of the
// Latin-1 letters, ideographs and Hebrew) and of `strictExtras`, rendered at width 0, and random strings of them, break
// the same under both in Chromium (the browser the line-breaking model follows) and Firefox (whose auto is strict),
// except next to a small kana or ー (U+30FC), class CJ: Chromium keeps no break before them under strict.
// WebKit is not claimed: under strict it breaks ASCII with ICU instead of its own pair table (e-mail, 1/2), and wrapping
// text is Unknown for WebKit anyway (textBrowserMismatch).
const strictConditional = new Set([...'ぁぃぅぇぉっゃゅょゎゕゖァィゥェォッャュョヮヵヶー']);
const strictExtras = new Set([...'¥©®±×★☆／→※°\u00A0']);
const hex = (c: string) => `U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`;
/**
 * Why line-break: strict may break text elsewhere than auto in Chromium or Firefox (a reason), or null when it breaks
 * it at the same places. segments: the pieces of text a box lays out (its own, its inline elements', generated text,
 * the text its contract measured). '…' is dynamic text (the adapters' rendering of an expression; a literal one cannot
 * be told apart): any string of `characters`, or not known without them.
 */
export function strictLineBreakIssue(segments: any, {characters}: any = {}): string | null {
  const texts = segments.map((t: any) => String(t).replace(/[\t\n\r\f]/g, ' '));
  const dynamic = texts.some((t: any) => t.includes('…'));
  if (dynamic && characters === undefined) return 'has dynamic text (…) whose characters are not known (chars in data-veriss)';
  const all = [...texts.join(''), ...(dynamic ? characters : '')];
  const outside = all.find(c => c !== ' ' && c !== '…' && !lineClass(c) && !strictExtras.has(c));
  if (outside) return `has ${hex(outside)}, outside the characters measured under strict`;
  const conditional = all.find(c => strictConditional.has(c));
  if (conditional) return `has ${conditional} (${hex(conditional)}), with no break before it under strict`;
  return null;
}
// text-autospace (CSS Text 4 §6.4): normal inserts 1/8 em between an ideograph and a letter or digit next to it, in
// Chromium, Firefox and WebKit alike (the initial value is no-autospace in all three); Firefox and WebKit also read
// ideograph-alpha and ideograph-numeric, which Chromium drops. The insertion is not modeled: text is laid out as under
// no-autospace only where no ideograph meets a letter or digit in any of the three browsers.
// Each browser's classes, measured over every BMP code point next to 日, あ, a and 1 with normal against no-autospace
// (e2e/layout-text-autospace.spec.mjs), are disjoint, but not the same: Chromium spaces Hangul, Yi, Bopomofo letters,
// 〆 and the vertical kana repeat marks as ideographs where Firefox and WebKit space them as letters, and Firefox and
// WebKit also space halfwidth katakana as letters. So the bits hold two profiles (each a superset of what its browsers
// space; a pair is checked if it meets in either):
//  - ideograph: Han, Hiragana, Katakana, Bopomofo, Hangul and Yi by Script_Extensions, and the kana and CJK stroke
//    blocks, but no punctuation or space (「 。 ・ are spaced nowhere); for Firefox and WebKit, not the letters above;
//  - letter or digit: any letter, mark, number or private-use character but a fullwidth form (Ａ ０ are spaced
//    nowhere) and Han, Hiragana or Katakana; for Chromium not the letters above either, for Firefox and WebKit save them,
//    halfwidth katakana and the ideographic tone marks (WebKit's marks).
const autospaceCJK = /[\p{scx=Han}\p{scx=Hira}\p{scx=Kana}\p{scx=Bopo}\p{scx=Hang}\p{scx=Yiii}\u3040-\u30FF\u3190-\u31FF]/u, autospaceNotIdeograph = /[\p{P}\p{Z}]/u;
const autospaceLetter = /[\p{L}\p{M}\p{N}\p{Co}]/u, autospaceKana = /[\p{scx=Han}\p{scx=Hira}\p{scx=Kana}\uFF01-\uFF5E]/u;
// Ideographs in Chromium, letters in Firefox and WebKit; and letters in Firefox or WebKit among Han, kana and fullwidth forms.
const autospaceSwapped = /[\p{scx=Hang}\p{scx=Yiii}\p{sc=Bopo}\u02C7\u02C9-\u02CB\u3006\u3031-\u3035\u303C]/u, autospaceKanaLetter = /[\u02C7\u02C9-\u02CB\u3006\u302A-\u302D\u3031-\u3035\u303C\uFF66-\uFF9F]/u;
// Measured over plane 1 next to 日, a and 1: Chromium spaces Tangut, Khitan and Nushu as ideographs (Firefox and WebKit
// space them nowhere, as letters); Firefox and WebKit space the kana of plane 1 (kana supplement and extensions, small
// kana) as letters next to kana and Han, and U+16FE2 (old Chinese hook mark) as an ideograph.
const autospaceChromiumIdeograph = /[\u{16FE0}\u{16FE1}\u{17000}-\u{18AFF}\u{18B00}-\u{18CFF}\u{18D00}-\u{18DFF}\u{1B170}-\u{1B2FF}]/u;
const autospaceSupplementKana = /[\u{1AFF0}-\u{1B16F}]/u, autospaceHookMark = /\u{16FE2}/u;
// Under a Chinese language on the block (the primary subtag, measured in Chromium over every two- and three-letter one),
// Chromium spaces Po punctuation from ideographs as a letter, but for these (measured over the BMP; Po elsewhere is
// taken to be spaced). Firefox and WebKit do not; nor does Chromium under another language or none.
const autospaceChinese = new Set(['zh', 'cdo', 'cjy', 'cmn', 'cnp', 'cpx', 'csp', 'czh', 'czo', 'gan', 'hak', 'hnm', 'hsn', 'luh', 'lzh', 'mnp', 'nan', 'sjc', 'wuu', 'yue']);
const autospaceChinesePunctuation = /\p{Po}/u, autospaceUnspacedPunctuation = /["'*/\u00B7\u2020\u2021\u2026\u3001-\u3003\u303D\u30FB\uFE10-\uFE19\uFE30-\uFE6B\uFF01-\uFF65]/u;
// A dynamic lang may be Chinese.
const autospaceChineseLang = (lang: string) => lang === '<dynamic>' || (typeof lang === 'string' && autospaceChinese.has(lang.trim().toLowerCase().split('-')[0]));
// Characters Firefox looks past for the neighbours of a character (joiners, bidi controls, the soft hyphen, emoji
// modifiers, tags and other invisible ones; WebKit past a preserved tab): they part no pair.
const autospaceInvisible = /[\p{DI}\p{Cf}\u{1F3FB}-\u{1F3FF}\t]/u;
// Firefox removes a collapsible segment break (with the white space around it) between two East Asian wide, fullwidth
// or halfwidth characters but Hangul (CSS Text 3 §4.1.3), which then meet; Chromium and WebKit keep a space. A superset
// of those among the characters with a class (Bopomofo, Yi, the plane 1 ideographs and kana); Hangul is left out (measured).
const autospaceWide = /[\p{scx=Han}\p{scx=Hira}\p{scx=Kana}\p{scx=Bopo}\p{scx=Yiii}\u2E80-\u303F\u3040-\u31FF\uA000-\uA4CF\uF900-\uFAFF\uFE10-\uFE6F\uFF00-\uFFEF\u{16FE0}-\u{18DFF}\u{1AFF0}-\u{1B2FF}\u{1F200}-\u{1F2FF}\u{20000}-\u{3FFFD}]/u, autospaceHangul = /\p{scx=Hang}/u;
const autospaceWideNotHangul = (c: string) => autospaceWide.test(c) && !autospaceHangul.test(c);
/**
 * The text-autospace classes a character may have: in Chromium 1 ideograph, 2 letter or digit; in Firefox or WebKit
 * 4 ideograph, 8 letter or digit. chinese: the text is in a Chinese language (Chromium spaces punctuation, see above).
 */
export function autospaceBits(c: string, chinese = false): number {
  const cjk = autospaceCJK.test(c) && !autospaceNotIdeograph.test(c), letter = autospaceLetter.test(c), kana = autospaceKana.test(c), swapped = autospaceSwapped.test(c);
  const chromiumIdeograph = autospaceChromiumIdeograph.test(c), supplementKana = autospaceSupplementKana.test(c);
  const chinesePunctuation = chinese && autospaceChinesePunctuation.test(c) && !autospaceUnspacedPunctuation.test(c);
  return (cjk || chromiumIdeograph ? 1 : 0) | ((letter && !kana && !swapped && !chromiumIdeograph) || chinesePunctuation ? 2 : 0)
    | ((cjk && !swapped) || autospaceHookMark.test(c) ? 4 : 0) | (letter && (!kana || autospaceKanaLetter.test(c) || supplementKana) ? 8 : 0);
}
const autospaceMeet = (a: number, b: number) => ((a & 1) && (b & 2)) || ((a & 2) && (b & 1)) || ((a & 4) && (b & 8)) || ((a & 8) && (b & 4));
/**
 * Where text-autospace (any value other than no-autospace) may widen text: a reason, or null when no ideograph meets a
 * letter or digit in it, so it is spaced nowhere in Chromium, Firefox and WebKit. segments: as for strictLineBreakIssue.
 * One piece is checked pair by pair (a character meets the next one, and the one after invisible characters); across
 * several pieces (inline elements, generated text, joined text nodes) the neighbours are not known, so characters at the
 * edge of a piece, or next to a space, may meet any other such one. lang: the language (or languages) of the block, its
 * lang attribute as css.ts keeps it ('' none, '<dynamic>').
 */
export function autospaceIssue(segments: any, {characters, lang}: any = {}): string | null {
  const chinese = (Array.isArray(lang) ? lang : [lang]).some(autospaceChineseLang);
  const raw = segments.map(String), texts = raw.map((t: string) => t.replace(/[\n\r\f]/g, ' '));
  // Firefox: wide characters across a segment break (above).
  // (Looking past invisible characters, as for neighbours.)
  for (const text of raw.map((t: any) => [...t].filter(c => c === '\t' || !autospaceInvisible.test(c)).join(''))) for (const m of text.matchAll(/(\P{White_Space})[ \t\f]*[\n\r][ \t\n\r\f]*(?=(\P{White_Space}))/gu)) {
    const [a, b] = [m[1], m[2]], x = autospaceBits(a, false), y = autospaceBits(b, false);
    if (autospaceWideNotHangul(a) && autospaceWideNotHangul(b) && (((x & 4) && (y & 8)) || ((x & 8) && (y & 4)))) return `has ${a} and ${b} across a line break in the source, which Firefox removes between wide characters (they meet: an ideograph next to a letter), where text-autospace inserts space`;
  }
  const dynamic = texts.some((t: any) => t.includes('…'));
  if (dynamic && characters === undefined) return 'has dynamic text (…) whose characters are not known (chars in data-veriss)';
  const several = texts.length > 1 || dynamic, edges = [];
  const bitsOf = (c: string) => autospaceBits(c, chinese);
  for (const text of texts) {
    const chars = [...text], bits = chars.map(bitsOf), invisible = chars.map(c => autospaceInvisible.test(c));
    // Whether the side of i is the edge of the piece or a space, looking past invisible characters.
    const open = (i: number, step: number) => { for (let j = i + step; ; j += step) { if (j < 0 || j >= chars.length || ' …'.includes(chars[j])) return true; if (!invisible[j]) return false; } };
    for (let i = 0; i < chars.length; i++) {
      if (!bits[i]) continue;
      for (let j = i + 1; j < chars.length; j++) {
        if (autospaceMeet(bits[i], bits[j])) return `has ${chars.slice(i, j + 1).join('')}, an ideograph next to a letter or digit${j > i + 1 ? ' (past invisible characters)' : ''}, where text-autospace inserts space`;
        if (!invisible[j]) break;
      }
      if (several && (open(i, -1) || open(i, 1))) edges.push(chars[i]);
    }
  }
  if (dynamic) for (const c of characters) if (bitsOf(c)) edges.push(c);
  const bits = [...new Set(edges)].map(c => [c, bitsOf(c)]);
  for (const [a, x] of bits) for (const [b, y] of bits) if (autospaceMeet(x, y)) return `has ${a} and ${b} (an ideograph and a letter or digit) in pieces whose order is not known (inline elements, generated or dynamic text), which text-autospace may space apart`;
  return null;
}
// word-break: break-all (CSS Text 3 §5.2) adds break opportunities inside words. Chromium's, measured pair by pair
// (tools/measure-break-all.mjs), do not follow one class rule (+ and \\ differ, as do ! and )), so the measured pairs are
// used as they are. A character outside the measured set stands for its group's measured one (each group was checked to
// agree next to every measured character): Latin-1 letters, ideographs and kana, small kana, iteration marks. Hebrew
// is not modeled under break-all.
let breakAllTable: any;
const smallKana = new Set([...'ぁぃぅぇぉっゃゅょゎゕゖァィゥェォッャュョヮヵヶ']);
function breakAllRepresentative(c: string) {
  if (breakAllTable.at.has(c)) return c;
  if (latin1(c) && c !== '\u00B7') return 'é';
  if (smallKana.has(c)) return 'ぁ';
  if (c === 'ヾ' || c === 'ゞ') return 'ヽ';
  if (lineClass(c) === 'ID') return '日';
  return null;
}
function breakAllOpportunities(text: string) {
  breakAllTable ??= (() => { const bytes = Uint8Array.from(atob(breakAllPairs), c => c.charCodeAt(0)), list = [...breakAllCharacters]; return {bytes, n: list.length, at: new Map(list.map((c, i) => [c, i]))}; })();
  const chars = [...text], {bytes, n, at} = breakAllTable;
  const reps = chars.map(c => c === ' ' ? ' ' : breakAllRepresentative(c));
  const bad = reps.findIndex(r => r === null);
  if (bad >= 0) fail(`Line breaking around U+${chars[bad].codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')} under word-break: break-all is not modeled`);
  // $ % + \\ next to a non-ASCII character follow ICU's numeric rule (UAX #14 LB25) by the digits around them, as under
  // word-break: normal (measured in triples); not modeled.
  const numeric = (c: string) => '$%+\\'.includes(c), other = (c: string) => !ascii(c) && c !== ' ';
  for (let i = 1; i < chars.length; i++) if ((numeric(chars[i - 1]) && other(chars[i])) || (numeric(chars[i]) && other(chars[i - 1]))) fail(`Line breaking at ${chars[i - 1]}${chars[i]} follows ICU's numeric rule, which is not modeled`);
  // A hyphen before a Latin-1 letter breaks or not by the character before it (measured in triples); not modeled.
  const hyphen = chars.findIndex((c, i) => c === '-' && i + 1 < chars.length && latin1(chars[i + 1]) && chars[i + 1] !== '\u00B7');
  if (hyphen >= 0) fail(`Line breaking at -${chars[hyphen + 1]} under word-break: break-all depends on the character before the hyphen, which is not modeled`);
  const out = [];
  for (let i = 1; i < chars.length; i++) {
    // A space always gives a break after it, never before it.
    if (reps[i] === ' ') continue;
    if (reps[i - 1] === ' ') { out.push(i); continue; }
    const k = at.get(reps[i - 1]) * n + at.get(reps[i]);
    if (bytes[k >> 3] & (1 << (k & 7))) out.push(i);
  }
  return out;
}
const collapse = (text: string) => text.replace(/[ \t\n\r\f]+/g, ' ').trim();
const codepoints = (text: string) => [...text];

/**
 * @param {{fonts: Record<string, {data: Uint8Array, weight?: number, sha256?: string, file?: string}>,
 *   shaper: {load(data: Uint8Array): number, info(handle: number): object, shape(handle: number, text: string, size: number, axes: object): object}}} input
 */
/**
 * The value tags of a font's MVAR table (OpenType: metrics that vary by instance), or [] without one. A table the
 * file does not hold in full counts as varying everything (unreadable: not assumed constant).
 */
export function mvarTags(data: Uint8Array<ArrayBufferLike>): string[] {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data ?? []);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), tag = (o: number) => String.fromCharCode(...bytes.subarray(o, o + 4));
  if (bytes.length < 12) return [];
  const tables = view.getUint16(4);
  for (let i = 0; i < tables; i++) {
    const at = 12 + 16 * i;
    if (at + 16 > bytes.length) return ['hasc', 'hdsc'];
    if (tag(at) !== 'MVAR') continue;
    const o = view.getUint32(at + 8);
    if (o + 12 > bytes.length) return ['hasc', 'hdsc'];
    const size = view.getUint16(o + 6), count = view.getUint16(o + 8);
    if (size < 4 || o + 12 + size * count > bytes.length) return ['hasc', 'hdsc'];
    return Array.from({length: count}, (_, k) => tag(o + 12 + size * k));
  }
  return [];
}

// Whether a font file (an sfnt, or every face of a collection) carries Apple Advanced Typography layout tables: morx,
// mort, kerx or trak. WebKit (Core Text) applies them under text-rendering: optimizeLegibility and not under auto, in
// Latin text too (measured: PingFang, Hoefler Text, Apple Chancery, Skia); the shaping here does not read them.
// Unreadable data counts as carrying them.
const aatCache = new WeakMap();
export function aatLayout(data: Uint8Array<ArrayBufferLike>): any {
  if (!(data instanceof Uint8Array)) return true;
  if (aatCache.has(data)) return aatCache.get(data);
  let found = true;
  try {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const tag = (at: number) => String.fromCharCode(...data.subarray(at, at + 4));
    const offsets = tag(0) === 'ttcf' ? Array.from({length: view.getUint32(8)}, (_, i) => view.getUint32(12 + 4 * i)) : [0];
    found = offsets.some(offset => Array.from({length: view.getUint16(offset + 4)}, (_, i) => tag(offset + 12 + 16 * i)).some(t => ['morx', 'mort', 'kerx', 'trak'].includes(t)));
  } catch { found = true; }
  aatCache.set(data, found);
  return found;
}

export function createTextMetrics({fonts, shaper, limits = {}}: { fonts: Record<string, FontEntry>; shaper: TextShaper; limits?: { characters?: number; maxLength?: number } | undefined }): TextMetrics {
  const maxCharacters = limits.characters ?? 128, maxLength = limits.maxLength ?? 1024;
  const loaded = new Map();
  // domainBounds figures by (font file, coordinates, size, characters, language): see there.
  const domainFigures = new Map();
  for (const [family, entry] of Object.entries(fonts ?? {})) {
    if (!entry?.data) fail(`Font ${family} has no data`);
    const handle = shaper.load(entry.data);
    if (handle < 0) fail(`Font ${family} could not be parsed`);
    loaded.set(family.trim().toLowerCase(), {family, entry, handle, info: shaper.info(handle)});
  }
  const lookup = (font: TextFontSpec): LoadedFont => {
    const found = loaded.get(String(font?.family ?? '').trim().toLowerCase());
    if (!found) fail(`No font file is mapped to family ${font?.family}`);
    const weight = font.weight ?? 400, axis = found.info.axes.find((a: { tag: string; min: number; default: number; max: number }) => a.tag === 'wght');
    if (axis) { if (weight < axis.min || weight > axis.max) fail(`font-weight ${weight} is outside the wght axis ${axis.min}..${axis.max}`); }
    else if (weight !== (found.entry.weight ?? 400)) fail(`font-weight ${weight} would be synthesized; map a font file with that weight`);
    // CSS font-weight selects the wght coordinate of a variable font.
    return {...found, axes: axis ? {wght: weight} : {}};
  };
  const shapeBounds = (font: TextFontSpec, text: string, language = 'und', ligatures = true) => {
    const {handle, axes} = lookup(font);
    const shaped: any = shaper.shape(handle, text, font.size, axes, language, ligatures);
    if (shaped.error) fail(`Shaping failed: ${shaped.error}`);
    if (shaped.missing_codepoints.length) fail(`Font ${font.family} lacks ${shaped.missing_codepoints.map((c: any) => `U+${c.toString(16).toUpperCase().padStart(4, '0')}`).join(', ')}; fallback fonts are not modeled`);
    // A line's advance is the sum of its glyph advances in either direction (bidi reordering moves glyphs, not
    // widths): Hebrew right-to-left runs measure like left-to-right ones (Chromium, measured). Arabic is shaped
    // differently from Chromium: on 18 strings in Noto Sans Arabic, Chromium renders a string from 0.32em narrower
    // to 0.38em wider than this shaping (e.g. ابحث هنا), so no allowance bounds it and it stays outside the model.
    if (/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/u.test(text)) fail('Arabic shaping is not modeled (it differs from Chromium)');
    if (shaped.runs.some((run: any) => !['ltr', 'rtl'].includes(run.direction))) fail('Only horizontal text is modeled');
    return shaped.bounds;
  };
  // Advances of short strings by (face, coordinates, size, language, ligatures, text): pairs and single characters,
  // which line breaking asks for again for each reading, its edge contract and its languages. Longer slices are kept by
  // breakLines per text (sliceWidths). Bounded: cleared when full.
  // Longer strings (a slice repeated elsewhere in the text) are kept up to a number of characters in all.
  const advances = new Map(), longAdvances = new Map(), longLimit = 4_000_000;
  let longChars = 0;
  const shape = (font: TextFontSpec, text: string, language?: string, ligatures?: boolean) => {
    if (text.length > 8) {
      const {handle, axes} = lookup(font), key = `${handle}\u0001${axes.wght ?? ''}\u0001${font.size}\u0001${language ?? ''}\u0001${ligatures === false ? 0 : 1}\u0001${text}`;
      let width = longAdvances.get(key);
      if (width === undefined) {
        width = shapeBounds(font, text, language, ligatures).advance_width;
        if (longChars + key.length > longLimit) { longAdvances.clear(); longChars = 0; }
        longAdvances.set(key, width); longChars += key.length;
      }
      return width;
    }
    const {handle, axes} = lookup(font), key = `${handle}\u0001${axes.wght ?? ''}\u0001${font.size}\u0001${language ?? ''}\u0001${ligatures === false ? 0 : 1}\u0001${text}`;
    let width = advances.get(key);
    if (width === undefined) {
      width = shapeBounds(font, text, language, ligatures).advance_width;
      if (advances.size >= 100_000) advances.clear();
      advances.set(key, width);
    }
    return width;
  };
  // The exact fit rule (exactFit) holds at a whole px size for glyphs drawn as in the font's default instance: a static
  // file, a variable font at its default wght (other axes stay at their defaults), or a line whose glyphs the weight
  // does not change (kana in Noto Sans JP). An interpolated weight's deltas are rounded on Linux (measured: Roboto at wght
  // 700 up to 0.094px narrower there, exact at its default 400; Noto Sans JP's Latin letters at 400, its default 100).
  // Returns null (not exact), or {base: the font as is or its default instance to compare a line's width with, dyadic:
  // its advances are exact in binary (2^n units per em)}.
  const fontExact = (font: TextFontSpec) => {
    if (!Number.isInteger(font.size)) return null;
    const {info} = lookup(font), axis = info.axes.find((a: { tag: string; min: number; default: number; max: number }) => a.tag === 'wght');
    return {base: !axis || (font.weight ?? 400) === axis.default ? font : {...font, weight: axis.default}, dyadic: (info.unitsPerEm & (info.unitsPerEm - 1)) === 0};
  };
  // Firefox (Gecko) takes a glyph's own advance in whole font units (the variation deltas of an interpolated weight
  // rounded), adds the kerning (GPOS) unrounded, and keeps the result in app units (1/60 CSS px); the line is the sum
  // (measured: Firefox 157 on Linux and macOS, Roboto at 11-28px and wght 300-700, every string exact). Returns the
  // line's width in app units (an integer).
  const ownAdvances = new Map();
  const ownAdvance = (font: TextFontSpec, cluster: string, language: string, count: number) => {
    const key = JSON.stringify([font.family, font.size, font.weight ?? 400, language, cluster]);
    if (!ownAdvances.has(key)) ownAdvances.set(key, shapeBounds(font, cluster, language, true).glyphs.map((g: any) => g.advance_width));
    const own = ownAdvances.get(key);
    return own.length === count ? own : null;
  };
  const firefoxUnits = (font: TextFontSpec, text: string, language: string, ligatures: boolean) => {
    const scale = font.size / lookup(font).info.unitsPerEm, chars = codepoints(text);
    const glyphs = shapeBounds(font, text, language, ligatures).glyphs;
    return glyphs.reduce((total: number, g: any) => {
      // The glyph's advance on its own: its cluster shaped alone (one glyph each, so no kerning), else the advance.
      const cluster = glyphs.filter((o: any) => o.text_start === g.text_start);
      const own = ownAdvance(font, chars.slice(g.text_start, g.text_end).join(''), language, cluster.length)?.[cluster.indexOf(g)] ?? g.advance_width;
      return total + appUnits(Math.round(clean(own / scale)) * scale + (g.advance_width - own));
    }, 0);
  };
  // A line's advance: each script run shaped on its own (see scriptSegments).
  // letter-spacing (font.letterSpacing, px) adds its value after every character and turns optional ligatures off
  // (CSS Text 3 §8.2; Chromium).
  // ー between hiragana and katakana is shaped with both in Chromium: Noto Sans JP kerns ア|ー and ー|て in アーて (0.12em
  // narrower than アー and て apart) and ー|ア in あーア (measured, macOS and Linux), so the pair across those runs adds
  // its kerning (bridge).
  const shapeLine = (font: TextFontSpec, text: string, language: string | undefined) => {
    const ls = font.letterSpacing ?? 0, segments = scriptSegments(text);
    return segments.reduce((total, segment, k) => total + shape(font, segment, language, !ls) + (k ? bridge(font, [...segments[k - 1]].at(-1), [...segment][0], language, !ls) : 0), 0) + ls * [...text].length;
  };
  const bridge = (font: TextFontSpec, x: string | undefined, y: string, language: string | undefined, ligatures: boolean) => bridged(x, y) ? clean(shape(font, x + y, language, ligatures) - shape(font, x!, language, ligatures) - shape(font, y, language, ligatures)) : 0;
  // How much narrower than its shaping Chromium may draw text, beyond the per-run allowance: none where the exact fit
  // rule's conditions hold (a whole px size, glyphs as in the default instance), else 1/512 of its width (lowerBound).
  // Measured (the drawn width of one line in Chromium, Linux and macOS): up to 0.41px under the shaped width less 2k/64
  // at 19.8px, 0.048px at 24px in an interpolated weight.
  const drift = (font: TextFontSpec, text: string, language: string | undefined) => {
    if (!text) return 0;
    const exact = rightToLeft.test(text) ? null : fontExact(font), width = shapeLine(font, text, language);
    return exact && (exact.base === font || shapeLine(exact.base, text, language) === width) ? 0 : width / 512;
  };
  // Firefox's line (in app units): each word and each space shaped on its own (no kerning across a space, measured:
  // "a T" in Roboto), letter-spacing in app units too.
  const firefoxLine = (font: TextFontSpec, text: string, language: string) => { const ls = font.letterSpacing ?? 0; return scriptSegments(text).flatMap(segment => segment.split(/( )/u).filter(Boolean)).reduce((total, word) => total + firefoxUnits(font, word, language, !ls), 0) + appUnits(ls) * [...text].length; };
  // The content language selects locl glyphs (Noto Sans JP's apostrophe and
  // quotes differ under ja). The document language is not modeled, so every
  // listed language is measured: bounds take the widest, line profiles keep
  // only counts on which all languages agree. Languages that shape this text
  // exactly like 'und' (every character and adjacent pair) are skipped.
  // A declared content language (`lang`) is measured alone; the core checks the element's lang attribute.
  const checkLang = (lang: string | undefined) => { if (lang !== undefined && (typeof lang !== 'string' || !languageTag.test(lang))) fail(`Invalid lang ${JSON.stringify(lang)}: use a BCP 47 tag such as ja or en`); };
  const languagesFor = (font: TextFontSpec, chars: string[], lang: string | undefined) => lang !== undefined ? [lang] : ['und', ...contentLanguages.filter(language => chars.some((c, i) =>
    shape(font, c, language) !== shape(font, c) || (i && shape(font, chars[i - 1] + c, language) !== shape(font, chars[i - 1] + c))))];
  const provenance = (font: TextFontSpec) => {
    const {entry, info} = lookup(font);
    // wght: a variable font's weight axis (the weights it serves, and what a browser takes for an @font-face with no
    // font-weight descriptor); a static file has none.
    const axis = info.axes.find((a: { tag: string; min: number; default: number; max: number }) => a.tag === 'wght');
    return {family: font.family, size: font.size, weight: font.weight ?? 400, ...(axis ? {wght: [axis.min, axis.max]} : {}), unitsPerEm: info.unitsPerEm, ...(entry.data ? {aat: aatLayout(entry.data)} : {}),
      ...(entry.file ? {file: entry.file} : {}), ...(entry.sha256 ? {sha256: entry.sha256} : {}), shaper: 'mizchi/font@0.8.0 shape_text (kerning, ligatures)'};
  };

  /** Single-line width of a fixed string after white-space collapsing. */
  function measureText({font, text, lang}: { font: TextFontSpec; text: string; lang: string | undefined }) {
    checkLang(lang);
    if (typeof text !== 'string') fail('Text content must be a string');
    const collapsed = collapse(text);
    if (!collapsed) return {text: collapsed, width: 0, bound: 0};
    const width = shapeLine(font, collapsed, lang);
    const languages = languagesFor(font, codepoints(collapsed), lang);
    const shaped = languages.map(language => shapeLine(font, collapsed, language));
    const bound = Math.max(...shaped.map(w => textBound(collapsed, w)));
    // Firefox's width (checked against Firefox 157 on Latin text, docs/adr/0010): the widest language, and its bound.
    const firefox = firefoxModeled(collapsed) ? (units => ({width: units / APP_UNIT, bound: Math.ceil(clean(units * UNIT / APP_UNIT)) / UNIT}))(Math.max(...languages.map(language => firefoxLine(font, collapsed, language)))) : null;
    // The line's width as a range (checklist D3: text-align moves the line by it): the narrowest shaping less the
    // allowance, up to the bound.
    const narrower = Math.max(...languages.map(language => drift(font, collapsed, language)));
    return {text: collapsed, width, bound, range: [Math.max(0, Math.min(...shaped) - 2 * scriptRuns(collapsed) / UNIT - narrower), bound], ...(firefox ? {firefox} : {})};
  }

  /**
   * Upper bounds for every string of 1..maxLength characters drawn from
   * `characters` (repetition allowed). Each character is shaped alone and in
   * every ordered pair; contextual effects spanning three or more characters
   * are outside the bound.
   */
  function domainBounds({font, characters, maxLength: length, lang}: any) {
    checkLang(lang);
    if (!Number.isSafeInteger(length) || length < 1 || length > maxLength) fail(`maxLength must be 1..${maxLength}`);
    const set = [...new Set(codepoints(String(characters ?? '')))];
    if (!set.length || set.length > maxCharacters) fail(`Use 1..${maxCharacters} distinct characters`);
    for (const c of set) if (/[\t\n\r\f\p{M}\p{Cf}\p{Cs}]/u.test(c) || /\p{Extended_Pictographic}/u.test(c)) fail(`Character U+${c.codePointAt(0)!.toString(16).toUpperCase()} forms clusters or line breaks that are not modeled`);
    // The per-character and pair figures depend on the font file, its variation coordinates, the size, the characters
    // (in order: the first widest is named) and the language only, not on the length. They take 1 + n + n² shapes
    // (9120 for printable ASCII), and a component asks for the same domain in every state and at both text sizes.
    const {handle, axes} = lookup(font);
    const key = JSON.stringify([handle, axes, font.size, set.join(''), lang ?? null]);
    let figures = domainFigures.get(key);
    if (!figures) {
      const languages = languagesFor(font, set, lang);
      const widestAdvance = (text: string) => Math.max(...languages.map(language => shape(font, text, language)));
      const advance = new Map(set.map(c => [c, widestAdvance(c)]));
      let widest = set[0], perCharacter = 0, pairAdjustment = 0;
      for (const [c, a] of advance) if (a > perCharacter) { perCharacter = a; widest = c; }
      for (const x of set) for (const y of set) pairAdjustment = Math.max(pairAdjustment, ...languages.map(language => clean(shape(font, x + y, language) - advance.get(x)! - advance.get(y)!)));
      figures = {perCharacter, pairAdjustment, widest};
      domainFigures.set(key, figures);
    }
    const {perCharacter, pairAdjustment, widest} = figures;
    const bounds = Array.from({length: length + 1}, (_, n) => n === 0 ? 0 : upperBound(n * perCharacter + (n - 1) * pairAdjustment));
    // Firefox: each glyph's advance may round up by half a font unit, then by half an app unit (1/120 px).
    const glyphRounding = font.size / 2 / lookup(font).info.unitsPerEm + 1 / (2 * APP_UNIT);
    const firefox = set.every(c => firefoxModeled(c)) ? {bounds: bounds.map((b, n) => n === 0 ? 0 : upperBound(n * (perCharacter + glyphRounding) + (n - 1) * pairAdjustment))} : null;
    return {characters: set.join(''), maxLength: length, perCharacter, pairAdjustment, widest, bounds, ...(firefox ? {firefox} : {})};
  }

  /**
   * Line breaking of fixed content under white-space: normal, word-break:
   * normal and line-break: auto, for the classes of `lineClass` (spaces,
   * ASCII, Latin-1 letters, CJK ideographs and kana, fullwidth brackets and
   * punctuation). Other characters are rejected.
   *
   * A line fits when the bound of its shaped text (trailing spaces hang) is at
   * most the available width, the same rule as a single line. Bounds are
   * multiples of 1/64 px, so the greedy result is constant on [k/64,
   * (k+1)/64) and the profile is found by stepping down from the widest line:
   * each greedy run fixes its breaks while the width stays at least its widest
   * fitting line. With the bound wider than the advance, a modeled line count
   * is never smaller than the browser's (a larger first line can only fit
   * when the modeled one does).
   */
  /** spacing: extra px per character (letter-spacing) and per space (word-spacing), e.g. WCAG 1.4.12. */
  // Shaped widths of a text's slices (by language, start and end), for the last texts broken: the plain contract, its
  // edge contract and its readings shape the same slices. Numbers, not strings (a slice is not kept); bounded per text
  // and to 3 texts, and dropped after each resolveBoxes.
  const sliceCaches = new Map();
  const sliceCacheFor = (key: string) => {
    let cache = sliceCaches.get(key);
    if (cache) { sliceCaches.delete(key); sliceCaches.set(key, cache); return cache; }
    cache = new Map(); sliceCaches.set(key, cache);
    while (sliceCaches.size > 3) sliceCaches.delete(sliceCaches.keys().next().value);
    return cache;
  };
  const sliceLimit = 1_500_000;
  function breakLines({font, text, overflowWrap = 'normal', wordBreak = 'normal', lang, spacing, extra: extraAt, weightAt, edges = false}: {font: TextFontSpec; text: string; overflowWrap?: string; wordBreak?: string; lang?: string | undefined; spacing?: any; extra?: any; weightAt?: any; edges?: any}) {
    spacing ??= font.letterSpacing ? {letter: font.letterSpacing, word: 0} : undefined;
    checkLang(lang);
    if (lang !== undefined && !breaksModeled(lang)) fail(`lang ${lang}: line breaking is verified for ${[...breakingLanguages].join(', ')}`);
    if (typeof text !== 'string') fail('Text content must be a string');
    if (!['normal', 'anywhere', 'break-word'].includes(overflowWrap)) fail(`overflow-wrap ${overflowWrap} is outside the line-breaking model`);
    const collapsed = collapse(text), chars = codepoints(collapsed);
    if (chars.length > maxLength) fail(`Wrapping text is limited to ${maxLength} characters`);
    const n = chars.length;
    // Atomic inline boxes (checklist D3: an image in wrapping text) are U+FFFC placeholders: a break opportunity on both
    // sides (measured: Chromium, Firefox and WebKit break before and after an image with no space around it), no glyph,
    // and their width as extra advance (extraAt).
    const placeholder = '\uFFFC', atomicAt = (i: number) => chars[i] === placeholder;
    let opportunities;
    if (chars.includes(placeholder)) {
      const map: number[] = [];
      chars.forEach((c, i) => { if (c !== placeholder) map.push(i); });
      map.push(n);
      const set = new Set(breakOpportunities(chars.filter(c => c !== placeholder).join(''), {wordBreak}).map(o => map[o]));
      chars.forEach((c, i) => { if (c === placeholder) { set.add(i); set.add(i + 1); } });
      opportunities = [...set].filter(o => o > 0 && o < n).sort((a, b) => a - b);
    } else opportunities = breakOpportunities(collapsed, {wordBreak});
    // text-spacing-trim (Chromium's default) halves adjacent fullwidth punctuation
    // through the font's halt feature, which the shaper does not apply.
    const punctuation = (c: string) => openings.has(c) || (closings.has(c) && !iterationMarks.has(c));
    const adjacent = chars.findIndex((c, i) => i && punctuation(c) && punctuation(chars[i - 1]));
    if (adjacent > 0) fail(`Adjacent fullwidth punctuation ${chars[adjacent - 1]}${chars[adjacent]} is trimmed by text-spacing-trim, which is not modeled`);
    const ends = [...opportunities, n];
    // Where the exact fit rule decides each line (no inline box edges or atomic boxes, one weight, no word-spacing, no
    // right-to-left word rounding), line breaks are exact; elsewhere a width between a line's lower bound and its bound
    // has no known count.
    const exactFont = !extraAt && !weightAt && !spacing?.word && !chars.some(c => /[\u0590-\u05FF]/u.test(c)) ? fontExact(font) : null;
    // In another instance than the default, the text's glyphs must shape to the same widths in both: every character, every
    // adjacent pair (kerning) and the whole text (longer contextual forms), once per language.
    const sameInstances = new Map();
    const sameInstance = (language: string | undefined) => {
      if (exactFont!.base === font) return true;
      if (!sameInstances.has(language)) {
        const same = (a: string, b: boolean) => shape(font, a, language, b) === shape(exactFont!.base, a, language, b), ligatures = !spacing?.letter;
        sameInstances.set(language, chars.every((c, i) => c === placeholder || (same(c, ligatures) && (!i || chars[i - 1] === placeholder || same(chars[i - 1] + c, ligatures)))) && scriptSegments(collapsed).every(segment => same(segment, ligatures)));
      }
      return sameInstances.get(language);
    };
    // Inline box edges (checklist D3): px added at characters (a box's left edges at its first character, its right
    // edges at its last), rounded up to the layout unit; a line counts those of the characters it sets.
    const edgeSum = (start: number, last: number) => { let t = 0; if (extraAt) for (let i = start; i < last; i++) t += extraAt[i] ?? 0; return Math.ceil(clean(t * UNIT)) / UNIT; };
    const edgeLow = (start: number, last: number) => { let t = 0; if (extraAt) for (let i = start; i < last; i++) t += extraAt[i] ?? 0; return Math.floor(clean(t * UNIT)) / UNIT; };
    // Chromium segments script runs over the whole paragraph; a line is a
    // slice of those runs, each part shaped and snapped on its own.
    const run: number[] = [];
    scriptSegments(collapsed).forEach((segment, k) => { for (const c of segment) run.push(k); });
    chars.forEach((c, i) => { if (c === placeholder) run[i] = -1 - i; });
    // A weight run (checklist D3: an inline box in another weight) is a shaping run of its own too.
    const fontAt = (i: number) => weightAt?.[i] !== undefined ? {...font, weight: weightAt[i]} : font;
    const sameRun = (i: number, j: number) => run[i] === run[j] && (weightAt?.[i] ?? null) === (weightAt?.[j] ?? null);
    const sliced = (start: number, end: number, last = end) => {
      const parts = [], fonts = [];
      for (let i = start; i < last; i++) { if (atomicAt(i)) continue; if (i === start || !sameRun(i, i - 1) || atomicAt(i - 1)) { parts.push(''); fonts.push(fontAt(i)); } parts[parts.length - 1] += chars[i]; }
      return {parts, fonts};
    };
    const slices = sliceCacheFor(JSON.stringify([font, lang ?? null, collapsed, weightAt ?? null, spacing ?? null]));
    const stride = (n + 1) * (n + 1);
    // Kerning (measured in Chromium, test/text-break-kerning.test.mjs). Chromium picks a line's end from the paragraph's
    // shaping, where a glyph's advance carries the kerning toward the next glyph of its run. In plain text a line ending
    // inside a pair with positive kerning has to fit with it, and one ending before a hanging space fits with the
    // (signed) kerning toward the space (Roboto T␠ is negative); negative kerning toward the next character is not used
    // (Chromium reshapes the line). Element edges inside the text (a span, a link, generated content: edges) split it into
    // items, and Chromium may then fit a line without the kerning across an edge, inside the line or at its end. The
    // edges are not known here, so with edges each line lies between two readings: every negative kerning in it lost and
    // a positive one at its end kept (widest), every positive kerning in it lost and a negative one at its end kept
    // (narrowest); widths where their line counts disagree get none (as for the trimmed bracket). The rendered line
    // keeps its kerning (measured), so only line breaking is affected. Weights stay one shaping run each (sameRun).
    const pairKernings = new Map();
    const pairKerning = (language: string | undefined, i: number) => { // the signed kerning of chars[i - 1] toward chars[i], 0 across runs
      if (i <= 0 || i >= n || atomicAt(i - 1) || atomicAt(i) || !sameRun(i - 1, i)) return 0;
      const key = `${language}\u0000${i}`;
      if (!pairKernings.has(key)) {
        const f = fontAt(i - 1), ligatures = !spacing?.letter, x = chars[i - 1], y = chars[i];
        pairKernings.set(key, clean(shape(f, x + y, language, ligatures) - shape(f, x, language, ligatures) - shape(f, y, language, ligatures)));
      }
      return pairKernings.get(key);
    };
    const prefixes = new Map(); // per language: sums of the positive and of the negative kerning of pairs 1..i
    const prefixOf = (language: string) => {
      if (!prefixes.has(language)) {
        const pos = [0], neg = [0];
        for (let i = 1; i < n; i++) { const k = pairKerning(language, i); pos.push(pos[i - 1] + Math.max(0, k)); neg.push(neg[i - 1] + Math.max(0, -k)); }
        prefixes.set(language, {pos, neg});
      }
      return prefixes.get(language);
    };
    // The kerning a line [start, last) (hanging spaces after last) adds to its own shaped width under a reading.
    // Plain text, two readings ('low', 'high') where a line's end kerning is not one value (measured):
    // - toward a hanging space the kerning counts only for text-align start or left (Roboto T T T T in 22.2px: T␠T fits
    //   on a line kerned −0.02em with start, not with right, center, end or justify); the contract does not know the
    //   alignment, so it lies between min(0, k) and max(0, k);
    // - a line that starts inside a kerned pair (the character or hanging space before it kerns toward its first one)
    //   is reshaped, and may lose its end kerning (T T T T AT … at 22.2px sets T␠T on the first line, T alone on the
    //   second).
    const lineKerning = (language: string, reading: string, start: number, last: number) => {
      const k = pairKerning(language, last), space = chars[last] === ' ';
      if (reading === 'high') return Math.max(0, k);
      if (reading === 'low') return space ? Math.min(0, k) : pairKerning(language, start) !== 0 ? 0 : Math.max(0, k);
      const {pos, neg} = prefixOf(language), inside = (from: number[]) => last - 1 > start ? from[last - 1] - from[start] : 0; // pairs start+1..last-1
      return reading === 'widest' ? inside(neg) + Math.max(0, k) : -inside(pos) + Math.min(0, k);
    };
    // The exact fit rule (exactFit, test/text-exact-fit.test.mjs) where its conditions hold (exactFont): a line's width
    // under each reading is fitted by it, with these windows (measured, Chromium on Linux and macOS):
    // - a pair whose kerning is not on its first glyph, or that shapes as one cluster, is not measured: such a line
    //   keeps the bounds (pairShape);
    // - a line starting off the 1/64px grid in the paragraph (kerning before it, letter-spacing), or inside a pair, is
    //   the difference of two snapped positions: in a font of 1000 units per em it fits from one unit under the rule
    //   (macOS) to one unit over it (Linux: ン英マ京秒バンを after バ|ン at 12px, 96.6px, does not fit 96.59375px);
    // - a line starting where the shaping is not safe to break (a kerned pair, or ー whose kerning depends on its
    //   neighbours) may be reshaped whole, without its end kerning (Linux: ーハ after へっ at 16px fits 32.140625px);
    // - in a font of 1000 units per em Chromium's runs are not always the model's (〜 splits one: ィ|くみ|〜|ごて at
    //   13px, 78.65px, fits from 78.65625px; Linux snaps each run of きぅちも…ギプ on its own), so a line surely fits only
    //   from the sum of its glyphs' snapped advances less a unit.
    const pairShapes = new Map();
    const pairShape = (language: string, i: number) => { // {first: the kerning on chars[i - 1]'s glyph, plain: none on chars[i]'s}
      if (i <= 0 || i >= n || atomicAt(i - 1) || atomicAt(i) || !sameRun(i - 1, i) && !bridged(chars[i - 1], chars[i])) return null;
      const key = `${language}\u0000${i}`;
      if (!pairShapes.has(key)) {
        const f = fontAt(i - 1), ligatures = !spacing?.letter, x = chars[i - 1], y = chars[i];
        const glyphs = shapeBounds(f, x + y, language, ligatures).glyphs, single = shape(f, x, language, ligatures), next = shape(f, y, language, ligatures);
        const split = glyphs.length === 2 && glyphs[0].text_start !== glyphs[1].text_start;
        pairShapes.set(key, {first: split ? clean(glyphs[0].advance_width - single) : clean(shape(f, x + y, language, ligatures) - single - next), plain: split && clean(glyphs[1].advance_width - next) === 0});
      }
      return pairShapes.get(key);
    };
    // The kerning of the pairs inside a line that Chromium shapes across two of the model's runs (ー, bridge).
    const bridges = (language: string, start: number, last: number) => { let t = 0; for (let i = start + 1; i < last; i++) if (!sameRun(i - 1, i) && !atomicAt(i - 1) && !atomicAt(i) && !weightAt && bridged(chars[i - 1], chars[i])) t += bridge(font, chars[i - 1], chars[i], language, !spacing?.letter); return t; };
    // Whether each character starts off the 1/64px grid in the paragraph (its run's glyph positions after the runs
    // before it), per language.
    const offGrids = new Map();
    const offGrid = (language: string, start: number) => {
      if (start <= 0) return false;
      if (!offGrids.has(language)) {
        const off = new Uint8Array(n + 1), ligatures = !spacing?.letter, ls = spacing?.letter ?? 0;
        let x = 0, i = 0;
        while (i < n) {
          if (atomicAt(i)) { off[i] = Number.isInteger(clean(x * UNIT)) ? 0 : 1; x += extraAt?.[i] ?? 0; i++; continue; }
          let j = i + 1; while (j < n && !atomicAt(j) && sameRun(j - 1, j)) j++;
          if (i > 0 && !atomicAt(i - 1) && bridged(chars[i - 1], chars[i])) x += bridge(fontAt(i), chars[i - 1], chars[i], language, ligatures);
          const text = chars.slice(i, j).join(''), glyphs = shapeBounds(fontAt(i), text, language, ligatures).glyphs, at = new Map();
          for (const g of glyphs) if (!at.has(g.text_start)) at.set(g.text_start, g.x);
          let unit = 0;
          for (let k = i; k < j; k++) { off[k] = at.has(unit) && Number.isInteger(clean((x + at.get(unit) + ls * (k - i)) * UNIT)) ? 0 : 1; unit += chars[k].length; }
          x += shape(fontAt(i), text, language, ligatures) + ls * (j - i);
          i = j;
        }
        offGrids.set(language, off);
      }
      return offGrids.get(language)[start] === 1;
    };
    // Per language: each character's glyph advance in its run's shaping (a cluster's on its first character), and the
    // sums of their snapped advances before each character (exact rule, 1000 units per em).
    const glyphUnitsBy = new Map();
    const glyphUnits = (language: string) => {
      if (!glyphUnitsBy.has(language)) {
        const advance = new Float64Array(n), units = new Float64Array(n + 1), ligatures = !spacing?.letter;
        let i = 0;
        while (i < n) {
          if (atomicAt(i)) { i++; continue; }
          let j = i + 1; while (j < n && !atomicAt(j) && sameRun(j - 1, j)) j++;
          const offsets = [];
          for (let k = i, unit = 0; k < j; k++) { offsets.push(unit); unit += chars[k].length; }
          const index = new Map(offsets.map((o, k) => [o, i + k]));
          for (const g of shapeBounds(fontAt(i), chars.slice(i, j).join(''), language, ligatures).glyphs) { const k = index.get(g.text_start); if (k !== undefined) advance[k] += g.advance_width; }
          i = j;
        }
        for (let k = 0; k < n; k++) units[k + 1] = units[k] + Math.ceil(clean(advance[k] * UNIT));
        glyphUnitsBy.set(language, {advance, units});
      }
      return glyphUnitsBy.get(language);
    };
    // Whether the exact rule let some line fit below its bound (then element edges may change the lines: edgeContract).
    let fitted = false;
    // Element edges split a line into items, each rounded on its own: up to a unit per character after the first
    // (measured, Linux: あい|うえ|おか|きく|けこ at 16px, 160px, fits from 160.140625px; ン<span>ち</span>ン from 48.03125px).
    const itemUnits = (start: number, last: number) => edges ? Math.max(0, last - start - 1) / UNIT : 0;
    const wordsSnap = (() => { const upem = lookup(font).info.unitsPerEm; return (upem & (upem - 1)) !== 0; })();
    const sizes = (language: string, reading: string) => {
      // The slice start..last: its shaped width with spacing, and its allowance in layout units (2k − 1 for k parts).
      const li = languages.indexOf(language);
      const measure = (start: number, last: number) => {
        const key = li * stride + start * (n + 1) + last;
        let width = slices.get(key), allowance = slices.get(-1 - key);
        if (width === undefined) {
          const {parts, fonts} = sliced(start, last);
          const extra = spacing ? parts.reduce((total, part) => total + [...part].length * spacing.letter + (part.match(/ /g) ?? []).length * spacing.word, 0) : 0;
          // Non-zero letter-spacing disables optional ligatures (CSS Text 3 §8.2), as Chromium does.
          width = parts.reduce((total, part, k) => total + shape(fonts[k], part, language, !spacing?.letter), 0) + extra;
          // (In a font whose units per em are not a power of two, Linux sets each word and space of a line on its own,
          // each rounded up: ド パン ハト 。 。 at 20px, 159.48px shaped, 159.53125px set.)
          allowance = 2 * parts.length - 1 + parts.reduce((total, part) => total + rtlWords(part), 0) + (wordsSnap ? 2 * chars.slice(start, last).filter(c => c === ' ').length : 0);
          if (slices.size >= sliceLimit) slices.clear();
          slices.set(key, width); slices.set(-1 - key, allowance);
        }
        return [width, allowance];
      };
      // The slice's glyphs' snapped advances (layout units) but its last one's, and that last advance (px, without its
      // kerning toward the next character), from the paragraph's glyphs (glyphUnits); spacing snapped once per part.
      const snapped = (start: number, last: number) => {
        const {units, advance} = glyphUnits(language), parts = (measure(start, last)[1] + 1) / 2;
        const ls = spacing ? Math.ceil(clean((spacing.letter * (last - start) + spacing.word * chars.slice(start, last).filter(c => c === ' ').length) * UNIT)) + parts : 0;
        return [units[last - 1] - units[start] + ls, advance[last - 1] - Math.max(0, pairShape(language, last)?.first ?? 0)];
      };
      // The bound (upper) of a line's width; in `lower` the least width a browser may give it (lowerBound), and with the
      // exact rule in fitFrom the width from which it surely fits and in fitBelow the one below which it surely does not.
      let lower = 0, fitFrom: number | undefined, fitBelow: undefined | number;
      const partsBound = (start: number, last: number, adjust = 0, exact = false) => {
        const [shaped, allowance] = measure(start, last), width = shaped - adjust;
        lower = lowerBound(width, (allowance + 1) / 2);
        if (exact && exactFont && sameInstance(language)) {
          [fitFrom, fitBelow] = exactFit(width, exactFont.dyadic && Number.isInteger((spacing?.letter ?? 0) * UNIT));
          if (!exactFont.dyadic) { const [units, tail] = snapped(start, last); fitFrom = Math.max(fitFrom, (units + Math.ceil(clean((tail - adjust) * UNIT)) - 1) / UNIT); }
        } else { fitFrom = undefined; fitBelow = undefined; }
        return width > 0 ? (Math.ceil(clean(width * UNIT)) + allowance) / UNIT : 0;
      };
      // Per line (key): its slot in values, four numbers: the bound, the lower bound, fit and fit.lower.
      const memo = new Map();
      let values = new Float64Array(1024), used = 0;
      const put = (key: number, upper: number, low: number, fit = upper, may = low) => {
        if (used + 4 > values.length) { const grown = new Float64Array(values.length * 2); grown.set(values); values = grown; }
        values.set([upper, low, fit, may], used); memo.set(key, used); used += 4;
      };
      const get = (key: number, k: number) => values[memo.get(key) + k];
      const bound = (start: number, end: number) => {
        const key = start * (n + 1) + end;
        if (!memo.has(key)) {
          let last = end; while (last > start && chars[last - 1] === ' ') last--; // trailing spaces hang
          if (last > start) {
            const kern = lineKerning(language, reading, start, last) + bridges(language, start, last);
            const upper = partsBound(start, last, -kern, true) + edgeSum(start, last) + itemUnits(start, last);
            const low = lower + edgeLow(start, last);
            // (A space before the line is a safe break: Roboto kerns ␠|T, and Chromium fits To WMW after it by the rule.)
            const before = chars[start - 1] === ' ' ? null : pairShape(language, start), after = pairShape(language, last), endKern = Math.max(0, pairKerning(language, last));
            if (fitFrom !== undefined && (before && !before.plain || after && !after.plain)) { fitFrom = undefined; fitBelow = undefined; }
            // A line starting off the grid (in any font, after a space too: Roboto 16px Type wo from 47.7265625px, 59.140625px
            // wide, fits from 59.140625px, not the unit below) may fit one unit either side of the rule.
            if (fitBelow !== undefined && (before?.first || offGrid(language, start))) { fitBelow -= 1 / UNIT; fitFrom! += 1 / UNIT; }
            if (fitBelow !== undefined && endKern > 0 && start > 0 && (before?.first || chars[start] === 'ー' || chars[start - 1] === 'ー')) fitBelow = Math.min(fitBelow, (Math.floor(clean((fitBelow - endKern) * UNIT)) - 1) / UNIT);
            // (Its words each rounded up on Linux: such a line surely fits only from its bound.)
            if (fitFrom !== undefined && !exactFont!.dyadic && chars.slice(start, last).includes(' ')) fitFrom = Math.max(fitFrom, upper - edgeSum(start, last) - itemUnits(start, last));
            // In a font of 1000 units per em, a line ending inside a positively kerned pair may fit a unit under the rule
            // on Linux (日日く before み at 15px in 日日パン日日くみ…, 45.6px: fits 45.578125px; 日くみ alone from
            // 30.59375px, as on macOS).
            if (fitBelow !== undefined && endKern > 0 && !exactFont!.dyadic) fitBelow -= 1 / UNIT;
            // A line ending before a negative kerning is reshaped from the last safe break: its width is the snapped
            // position there plus the snapped reshaped end, up to a unit over the rule (すてきなごてんでぜて before っ at
            // 20px: 199.4px, fits from 199.40625px on macOS).
            if (fitBelow !== undefined && after?.first < 0) { fitBelow = Math.min(fitBelow, exactFit(Math.max(0, fitFrom + after.first))[1]); fitFrom! += 1 / UNIT; }
            // Element edges split the line into items that snap on their own, about a unit more per edge (Linux:
            // 日日<span>パン</span>日日 at 16px, 96.8px plain, fits from 96.828125px; ン<span>ち</span>ン from 48.03125px):
            // with edges a line surely fits only from the bound.
            if (!edges && fitFrom! < upper) fitted = true;
            put(key, upper, low, edges ? upper : fitFrom ?? upper, fitBelow ?? low);
          } else put(key, 0, 0);
        }
        return get(key, 0);
      };
      // fit: the width from which the line surely fits (the exact rule, else the bound); fit.lower: below which it surely
      // does not (the exact rule, else lowerBound).
      bound.fit = (start: number, end: number) => { bound(start, end); return get(start * (n + 1) + end, 2); };
      (bound.fit as any).lower = (start: number, end: number) => { bound(start, end); return get(start * (n + 1) + end, 3); };
      (bound.fit as any).lower.lower = (bound.fit as any).lower;
      // allow-end (text-spacing-trim): a closing bracket ending a line that does
      // not otherwise fit may be set half-width. Chromium does so for some
      // languages and fonts only, so both outcomes are computed and widths where
      // they disagree get no line count (Unknown). A partial trim lies between.
      const trimmed = (start: number, end: any) => {
        let i = end - 1; while (i > start && chars[i] === ' ') i--;
        if (!closingBrackets.has(chars[i])) return bound(start, end);
        const key = -(start * (n + 1) + end) - 1;
        if (!memo.has(key)) { const upper = partsBound(start, i + 1, shape(fontAt(i), chars[i], language) / 2 - lineKerning(language, reading, start, i + 1) - bridges(language, start, i + 1)) + edgeSum(start, i + 1) + itemUnits(start, i + 1); put(key, upper, lower + edgeLow(start, i + 1)); }
        return get(key, 0);
      };
      // (A trimmed bracket's half width is not the browser's exactly: its fit keeps the bounds.)
      const trimmedKey = (start: number, end: any) => { let i = end - 1; while (i > start && chars[i] === ' ') i--; return closingBrackets.has(chars[i]) ? -(start * (n + 1) + end) - 1 : null; };
      trimmed.fit = (start: number, end: number) => trimmedKey(start, end) === null ? bound.fit(start, end) : trimmed(start, end);
      (trimmed.fit as any).lower = (start: number, end: any) => { const key = trimmedKey(start, end); if (key === null) return (bound.fit as any).lower(start, end); trimmed(start, end); return get(key, 1); };
      (trimmed.fit as any).lower.lower = (trimmed.fit as any).lower;
      return chars.some(c => closingBrackets.has(c)) ? [bound, trimmed] : [bound];
    };
    const emergency = overflowWrap !== 'normal';
    const languages = languagesFor(font, chars.filter(c => c !== placeholder), lang);
    // Whether any pair of the text kerns (then element edges may change its lines).
    const kerning = languages.some(language => chars.some((c, i) => pairKerning(language, i) !== 0));
    // Plain text has one reading unless some line can end before a kerned space or start inside a kerned pair.
    const breakAt = emergency ? chars.map((c, i) => i) : [...new Set([...ends, ...chars.flatMap((c, i) => c === ' ' && i + 1 < n ? [i + 1] : [])])];
    const varies = languages.some(language => chars.some((c, i) => c === ' ' && i > 0 && chars[i - 1] !== ' ' && pairKerning(language, i) !== 0) || breakAt.some(i => i > 0 && pairKerning(language, i) !== 0));
    const readings = edges && kerning ? ['widest', 'narrowest'] : varies ? ['low', 'high'] : ['high'];
    const variantLanguages: string[] = [], variants = languages.flatMap(language => readings.flatMap(reading => {
      const own = sizes(language, reading);
      variantLanguages.push(...own.map(() => language));
      return own;
    }));
    const bound = (start: number, end: number) => Math.max(...variants.map(size => size(start, end))); // the widest variant
    // Greedy lines at width w: the count, the widest line that fits (0 if every line is forced), and reach: the least
    // lower bound of the first line end that does not fit (by its bound) on any line. A browser fits a line whose width
    // lies between the two bounds by its own rounding (measured: kana set at exactly 16px fill an 80px line in Chromium,
    // whose bound is 80.078125px), so from reach on the breaks, and the count, are not known.
    // A line starting where an unbreakable run was broken (overflow-wrap: anywhere) takes its break opportunities from
    // the text after its start, as if the text began there (Chromium: ABCD-1234 at 14px in 12.4375px sets D | -1 | 2,
    // no break after a hyphen before a digit at the start of a line; ABCD-cdef sets D | - | c).
    const endSet = new Set(ends), localEnds = new Map();
    const endsFrom = (start: number) => {
      if (!emergency || start === 0 || endSet.has(start) || chars.includes(placeholder)) return ends;
      if (!localEnds.has(start)) localEnds.set(start, [...breakOpportunities(chars.slice(start).join(''), {wordBreak}).map(o => o + start), n]);
      return localEnds.get(start);
    };
    // A line broken inside an unbreakable run (overflow-wrap: anywhere) may or may not be set with the letter-spacing
    // after its last character (Chromium: AVo with letter-spacing 1px at 15px, 29.92px with it, fits 28.90625px): the
    // lower sweep takes a positive one off such a line, the upper adds a negative one, so the widths between are Unknown.
    const trailing = spacing?.letter ?? 0;
    const greedy = (w: number, size: any, breaks: number[] | undefined, lift = 0) => {
      let start = 0, count = 0, widest = 0, reach = Infinity;
      while (start < n) {
        const ends = endsFrom(start);
        let next = ends.findIndex((e: number) => e > start), best = -1;
        for (let k = next; k < ends.length && size(start, ends[k]) <= w; k++) best = k;
        let end;
        if (best >= 0) { end = ends[best]; widest = Math.max(widest, size(start, end)); if (best + 1 < ends.length) reach = Math.min(reach, size.lower(start, ends[best + 1])); }
        else if (emergency) {
          // An unbreakable run that does not fit is broken between characters (at least one per line).
          const limit = ends[next];
          reach = Math.min(reach, size.lower(start, limit));
          end = start + 1;
          for (let c = start + 1; c <= limit && size(start, c) + (c < limit ? lift : 0) <= w; c++) end = c;
          if (end < limit) reach = Math.min(reach, size.lower(start, end + 1));
          if (size(start, end) <= w) widest = Math.max(widest, size(start, end));
          if (chars.slice(end, limit).every(c => c === ' ')) end = limit;
        } else { end = ends[next]; if (next + 1 < ends.length) reach = Math.min(reach, size.lower(start, ends[next + 1])); }
        start = end; count++; breaks?.push(end);
      }
      return {count, widest, reach};
    };
    const width = n ? bound(0, n) : 0;
    // Line counts as an ascending step function, keeping the smallest width of each count.
    const sweep = (size: any, lift = 0) => {
      const runs = [];
      for (let w = Infinity; ;) {
        const {count, widest} = greedy(w, size, undefined, lift);
        runs.push({atLeastInlineSize: widest, lines: count});
        if (widest === 0) break;
        w = widest - 1 / UNIT;
      }
      const steps = [];
      for (const run of runs.reverse()) if (!steps.length || steps.at(-1)!.lines !== run.lines) steps.push(run);
      steps[0] = {atLeastInlineSize: 0, lines: steps[0].lines};
      return steps;
    };
    const at = (steps: any, w: number) => steps.filter((entry: any) => entry.atLeastInlineSize <= w).at(-1).lines;
    // Each variant (language × bracket trim) gives a step function; a width keeps a count only where all agree. Each
    // variant is swept with its bounds and with its lower bounds: every line a browser sets is at least as wide as the
    // lower bound and fits when its bound does, and the greedy count only grows with the line widths (each line ends
    // at least as far on narrower lines), so the browser's count lies between the two. Where they differ (a line
    // within the allowance of the width) the count is not known: Unknown, never the wider count.
    const sweeps = variants.flatMap(size => [sweep(size.fit, Math.max(0, -trailing)), sweep((size.fit as any).lower, -Math.max(0, trailing))]);
    const profile = [];
    for (const w of [...new Set(sweeps.flat().map(entry => entry.atLeastInlineSize))].sort((a, b) => a - b)) {
      const counts = new Set(sweeps.map(steps => at(steps, w))), lines = counts.size === 1 ? [...counts][0] : null;
      if (!profile.length || profile.at(-1)!.lines !== lines) profile.push({atLeastInlineSize: w, lines});
    }
    // Below one character, a browser keeps clusters such as ligatures whole when
    // it breaks a word: emergency-break profiles start at the widest character
    // (narrower boxes are Unknown). Without emergency breaks every width is modeled.
    const widestCharacter = Math.max(0, ...chars.map((c, i) => bound(i, i + 1)));
    const floor = emergency ? widestCharacter : 0;
    const covered = profile.filter(entry => entry.atLeastInlineSize > floor);
    const atFloor = profile.filter(entry => entry.atLeastInlineSize <= floor).at(-1);
    profile.splice(0, profile.length, {atLeastInlineSize: floor, lines: atFloor!.lines}, ...covered.filter((entry, i) => entry.lines !== (i ? covered[i - 1].lines : atFloor!.lines)));
    if (profile.length > 256) fail('The line profile has more than 256 steps; shorten the text');
    const pieces = ends.map((e, k) => [k ? ends[k - 1] : 0, e]);
    const minContent = overflowWrap === 'anywhere' ? widestCharacter : Math.max(0, ...pieces.map(([a, b]) => bound(a, b)));
    // A box sized to the min-content width is the bound's wide here (minContent), a browser's as little as the width below
    // which its widest piece surely does not fit: lines that fit only within that window give the model's box another
    // count than the browser's (Roboto 16px office red id at min-content: 39.65625px here, 39.640625px in Chromium, where
    // red id no longer fits). Where the count changes in the window, the count there is not known.
    const leastFit = (a: number, b: number) => Math.min(...variants.map(size => (size.fit as any).lower(a, b)));
    const minLeast = Math.max(floor, overflowWrap === 'anywhere' ? Math.max(0, ...chars.map((c, i) => leastFit(i, i + 1))) : Math.max(0, ...pieces.map(([a, b]) => leastFit(a, b))));
    if (minLeast < minContent && profile.some(entry => entry.atLeastInlineSize > minLeast && entry.atLeastInlineSize <= minContent)) {
      const past = minContent + 1 / UNIT, after = at(profile, past);
      const kept = [...profile.filter(entry => entry.atLeastInlineSize < minLeast), {atLeastInlineSize: minLeast, lines: null}, {atLeastInlineSize: past, lines: after}, ...profile.filter(entry => entry.atLeastInlineSize > past)];
      profile.splice(0, profile.length, ...kept.filter((entry, i) => !i || entry.lines !== kept[i - 1].lines));
    }
    // The intrinsic sizes as [least, most] a browser may take. Where the exact fit rule holds (and no bracket may be trimmed
    // at a line end), Chromium's are its shaped widths rounded up to a layout unit: the whole text's (max-content), and each
    // piece's (min-content) but a piece after the first, which may be a unit less in the paragraph (measured, macOS and
    // Linux, Roboto 11-24px: office 39.640625px at 16px both; Type in wo Vo Type wo a unit under). In a font of 1000
    // units per em, Linux sets the text up to a unit wider (Noto Sans JP), its words each rounded up (a line with spaces:
    // the bound), and its pieces in the paragraph's context (min-content: the window from minLeast). Elsewhere a
    // browser's is no less than the width below which the text surely does not fit on a line (fit.lower) and no more than
    // the bound.
    const roundUp = (w: number) => Math.ceil(clean(w * UNIT)) / UNIT;
    const trimEnd = (a: number, b: number) => { while (b > a && chars[b - 1] === ' ') b--; return chars.slice(a, b).join(''); };
    const exactIntrinsic = exactFont && !edges && !rightToLeft.test(collapsed) && !chars.some(c => closingBrackets.has(c)) && languages.every(language => sameInstance(language));
    const shapedUp = (text: string) => languages.map(language => roundUp(shapeLine(font, text, language)));
    const intrinsic = {min: [minLeast, minContent], max: [Math.max(minLeast, n ? leastFit(0, n) : 0), Math.max(width, minContent)]};
    // (Letter-spacing off the layout-unit grid is snapped per run, as in the fit rule (exactFit): its widths are not the
    // shaped width rounded up, so it keeps the range (Ta To at -0.3px: 37.4375px in Chromium, 37.421875px rounded up).)
    const dyadic = exactFont?.dyadic && Number.isInteger(clean((spacing?.letter ?? 0) * UNIT));
    if (exactIntrinsic && n && (dyadic || !spacing?.letter)) {
      const whole = shapedUp(trimEnd(0, n));
      intrinsic.max = dyadic ? [Math.min(...whole), Math.max(...whole)] : [Math.min(...whole), chars.includes(' ') ? intrinsic.max[1] : Math.min(intrinsic.max[1], Math.max(...whole) + 1 / UNIT)];
      if (dyadic && overflowWrap === 'normal') {
        // (A piece's last glyph keeps its kerning toward the character after it, a hanging space too, in Chromium's
        // min-content with text-align start: AT&T id at 16px, 38.171875px, T kerned -0.3125px toward the space. Toward
        // a hanging space it counts only for some alignments, so the piece lies between the two.)
        const each = pieces.map(([a, b]) => {
          let last = b; while (last > a && chars[last - 1] === ' ') last--;
          const text = chars.slice(a, last).join('');
          const widths = languages.flatMap(language => { const s = shapeLine(font, text, language), k = pairKerning(language, last); return [roundUp(s + Math.min(0, k)), roundUp(s + Math.max(0, k))]; });
          return [Math.min(...widths) - (a ? 1 / UNIT : 0), Math.max(...widths)];
        });
        intrinsic.min = [Math.max(0, ...each.map(e => e[0])), Math.max(0, ...each.map(e => e[1]))];
      }
      intrinsic.max = [Math.max(intrinsic.max[0], intrinsic.min[0]), Math.max(intrinsic.max[1], intrinsic.min[1])];
    }
    // Line layouts (break positions) per width interval: greedy breaks stay the same on [widest, w].
    // Only one variant (no language or bracket-trim ambiguity) without emergency breaks has a fixed layout.
    // One list per variant (language × bracket trim); with emergency breaks the layouts start at the widest character.
    const layouts = variants.map(size => {
      const list = [];
      for (let w = Infinity; ;) {
        const breaks: number[] = [], {widest, reach} = greedy(w, size.fit, breaks);
        // (breaks: null where the line breaks are not known, from the run's reach.)
        if (reach <= w && reach < Infinity) list.push({atLeastInlineSize: Math.max(reach, widest), below: w, breaks: null});
        if (reach > widest) list.push({atLeastInlineSize: widest, below: Math.min(w, reach), breaks});
        if (widest === 0 || list.length > 512) break;
        w = widest - 1 / UNIT;
      }
      list.reverse(); list[0].atLeastInlineSize = 0;
      return list;
    });
    return {text: collapsed, width, minContent, overflowWrap, profile, layouts, variantLanguages, floor, chars, kerning, fitted, intrinsic};
  }

  /**
   * Bounds of inline elements inside one line of fixed text (nowrap). `inline` maps a selector to
   * its text, which occurs once in the content. Offsets come from the prefix advance shaped alone and
   * as the whole minus the rest (kerning across the boundary lies between), widened by the layout
   * allowance; the vertical extent is the font's content area (hhea, or OS/2 typo with USE_TYPO_METRICS)
   * centred in the line, ±1px for Chromium's rounding of ascent and descent.
   */
  /**
   * Inline pieces in wrapping text: per width interval of a fixed line layout, the piece's line and
   * its bounds within that line (as inlineBounds); a piece split across lines has none there.
   */
  function wrappedInlineBounds({font, text, lang, inline, lines, extraAt, edges = {}, weights = {}, atomics = []}: {font: TextFontSpec; text: string; lang?: string | undefined; inline: Record<string, string>; lines: any; extraAt?: any; edges?: Record<string, any>; weights?: Record<string, number>; atomics?: any[]}) {
    // (Atomic placeholders U+FFFC are not shaped: their width is in extraAt.)
    const strip = (list: string[]) => list.filter(c => c !== '\uFFFC');
    const edgeSum = (a: number, b: number) => { let t = 0; if (extraAt) for (let i = a; i < b; i++) t += extraAt[i] ?? 0; return t; };
    const collapsed = lines.text, out: Record<string, any> = {}, cp = [...collapsed];
    const parts = (from: number, to: number) => cp.slice(from, to).join('').split('\uFFFC').filter(Boolean);
    const advance = (from: number, to: number, language: string) => parts(from, to).reduce(([low, high], part) => {
      const width = shapeLine(font, part, language), slack = (2 * scriptRuns(part) + rtlWords(part)) / UNIT;
      return [low + Math.max(0, width - slack - drift(font, part, language)), high + textBound(part, width)];
    }, [0, 0]);
    const languages = languagesFor(font, codepoints(collapsed).filter(c => c !== '\uFFFC'), lang);
    // The width axis split at every variant's layout boundary; each piece holds where every variant keeps the element on one line.
    const cuts = [...new Set([lines.floor, ...lines.layouts.flatMap((list: ({ atLeastInlineSize: number; below: number; breaks: number[] | null })[]) => list.map((l: { atLeastInlineSize: number; below: number; breaks: number[] | null }) => l.atLeastInlineSize))])].filter(w => w >= lines.floor).sort((a, b) => a - b);
    // The most any line's widened width exceeds its shaped width (textBound): ceil + (2k − 1 + rtl words)/64, k script runs.
    const allowance = (2 + 2 * scriptRuns(collapsed) + rtlWords(collapsed)) / UNIT;
    const {ascent, descent} = baselineMetrics(font), halfLeading = (font.lineHeight - ascent - descent) / 2, baseline = [ascent + Math.floor(halfLeading), ascent + Math.ceil(halfLeading)];
    const entries = [...Object.entries(inline ?? {}).map(([selector, piece]) => ({selector, piece})), ...atomics.map((a: { k: string; w: number; h: number; at: number; index: number }) => ({selector: a.k, atomic: a}))] as { selector: string; piece?: string; atomic?: any }[];
    for (const {selector, piece, atomic} of entries) {
      const part = atomic ? '\uFFFC' : collapse(piece!), at = atomic ? null : collapsed.indexOf(part);
      if (!atomic && (!part || at < 0 || collapsed.indexOf(part, at + 1) >= 0)) fail(`${selector}: inline text ${JSON.stringify(piece)} must occur exactly once in the content`);
      const start = atomic ? atomic.index : [...collapsed.slice(0, at)].length, end = start + (atomic ? 1 : [...part].length);
      const place = (layout: { atLeastInlineSize: number; below: number; breaks: number[] | null; } | undefined, language: string) => {
        const line = layout!.breaks!.findIndex((e: number) => e > start), from = line ? layout!.breaks![line - 1] : 0;
        if (end > layout!.breaks![line]) return null;
        let to = layout!.breaks![line]; while (to > end && cp[to - 1] === ' ') to--;
        // Weighted pieces (checklist D3): the line is shaped as its font runs; a weighted piece split by the line is not
        // modeled there (no bounds).
        const spanOf = (k: string) => { const q = collapse(inline[k]), a = [...collapsed.slice(0, collapsed.indexOf(q))].length; return [a, a + [...q].length]; };
        const lineWeights = Object.keys(weights).filter(k => { const [a, b] = spanOf(k); return a < to && b > from; });
        if (lineWeights.some(k => { const [a, b] = spanOf(k); return a < from || b > to; })) return null;
        const runsOn = (a: number, b: number) => lineWeights.length ? fontRuns({font, text: strip(cp.slice(a, b)).join(''), lang: language, pieces: Object.fromEntries([...new Set([...lineWeights, selector])].filter(k => { const [x, y] = spanOf(k); return x >= a && y <= b; }).map(k => [k, inline[k]])), weights: Object.fromEntries(lineWeights.map(k => [k, weights[k]])), selector}) : null;
        if (atomic && lineWeights.length) return null;
        const lineRuns = atomic ? null : runsOn(from, to);
        let raw;
        if (atomic) {
          const [low, high] = advance(from, start, language);
          raw = {start: [low, high], end: [low, high], top: [baseline[0] - atomic.h, baseline[1] - atomic.h], bottom: [baseline[0], baseline[1]]};
        } else if (lineRuns) raw = lineRuns.inline[selector];
        else if (!atomics.length) raw = inlineBounds({font, text: cp.slice(from, to).join(''), lang: language, inline: {[selector]: part}}, start - from)[selector];
        else {
          const runStart = start === 0 ? 0 : Math.max(from, cp.lastIndexOf('\uFFFC', start - 1) + 1), nextAtom = cp.indexOf('\uFFFC', end);
          const runEnd = nextAtom < 0 ? to : Math.min(nextAtom, to);
          const [low, high] = advance(from, runStart, language);
          const b = inlineBounds({font, text: cp.slice(runStart, runEnd).join(''), lang: language, inline: {[selector]: part}, preserveSpaces: true}, start - runStart)[selector];
          raw = {...b, start: [b.start[0] + low, b.start[1] + high], end: [b.end[0] + low, b.end[1] + high]};
        }
        // The edges of the boxes before it on the line, and its own (checklist D3): its border box starts after its left
        // margin and ends before its right margin. (The layout unit rounding of each edge sum is in the slack.)
        const [ml, , , mr] = edges[selector] ?? [0, 0, 0, 0], unit = extraAt ? 1 / UNIT : 0;
        const before = edgeSum(from, start) + ml, through = edgeSum(from, end) - mr;
        const b = {...raw, start: [raw.start[0] + before - unit, raw.start[1] + before + unit], end: [raw.end[0] + through - unit, raw.end[1] + through + unit]};
        const shift = line * font.lineHeight;
        // The line's own width without the spaces that hang at its end (checklist D3: text-align moves it by that).
        let last = layout!.breaks![line]; while (last > from && cp[last - 1] === ' ') last--;
        const lineText = strip(cp.slice(from, last)).join(''), w = lineText ? shapeLine(font, lineText, language) : 0, slack = 2 * scriptRuns(lineText) / UNIT, ex = edgeSum(from, last);
        const widthRuns = lineWeights.length && lineText ? runsOn(from, last) : null;
        // The kerning toward the character after the line (breakLines: Chromium may fit the line with it) may be in the
        // line's width too: not measured, so the range takes it on either side.
        const pair = last > from && last < cp.length && !cp.slice(last - 1, last + 1).includes('\uFFFC') ? cp[last - 1] + cp[last] : '';
        const kern = pair && scriptSegments(pair).length === 1 ? clean(shapeLine(font, pair, language) - shapeLine(font, cp[last - 1], language) - shapeLine(font, cp[last], language)) : 0;
        const range = widthRuns ? widthRuns.range : atomics.length
          ? advance(from, last, language).map((width, i) => width + (i === 0 ? ex : Math.ceil(clean(ex * UNIT)) / UNIT))
          : [Math.max(0, w - slack - drift(font, lineText, language) + ex), textBound(lineText, w) + Math.ceil(clean(ex * UNIT)) / UNIT];
        return {line, ...b, top: b.top.map((v: number) => v + shift), bottom: b.bottom.map((v: number) => v + shift), lineWidth: [Math.max(0, range[0] + Math.min(0, kern)), range[1] + Math.max(0, kern)]};
      };
      const steps = [];
      cuts.forEach((w, k) => {
        const below = k + 1 < cuts.length ? cuts[k + 1] : null;
        // Variant v (languages × trims × kerning in breakLines order, variantLanguages) at width w.
        // (A layout whose breaks are not known at w, near a line break: no bounds.)
        const counts = lines.layouts.map((list: ({ atLeastInlineSize: number; below: number; breaks: number[] | null })[]) => list.filter((l: { atLeastInlineSize: number; below: number; breaks: number[] | null }) => l.atLeastInlineSize <= w).at(-1)!.breaks?.length);
        if (counts.includes(undefined)) { steps.push({atLeastInlineSize: w, below, split: true}); return; }
        const placed = lines.layouts.map((list: ({ atLeastInlineSize: number; below: number; breaks: number[] | null })[], v: number) => place(list.filter((l: { atLeastInlineSize: number; below: number; breaks: number[] | null }) => l.atLeastInlineSize <= w).at(-1), lines.variantLanguages?.[v] ?? languages[Math.floor(v / (lines.layouts.length / languages.length))]));
        if (placed.some((p: any) => !p) || new Set(placed.map((p: any) => p.line)).size > 1 || new Set(counts).size > 1) { steps.push({atLeastInlineSize: w, below, split: true}); return; }
        const hull = (key: string) => [Math.min(...placed.map((p: any) => p[key][0])), Math.max(...placed.map((p: any) => p[key][1]))];
        // alignBelow (checklist D3): the next layout starts at its widened width, so within the allowance below it the
        // browser may already lay the text out that way, with other line widths: text-align only holds below that.
        steps.push({atLeastInlineSize: w, below, line: placed[0].line, lines: counts[0], start: hull('start'), end: hull('end'), top: hull('top'), bottom: hull('bottom'), lineWidth: hull('lineWidth'), ...(below !== null ? {alignBelow: Math.max(w, below - allowance)} : {})});
      });
      if (lines.floor > 0) steps.unshift({atLeastInlineSize: 0, below: lines.floor, split: true});
      out[selector] = steps;
    }
    return out;
  }
  /**
   * One line of text with some inline pieces in another weight: the runs (the pieces and the text between them), each
   * shaped in its own font; the width, its bound (each run rounded and allowed for on its own) and every piece's
   * bounds, its edges carrying the allowance of every run before it. The vertical extent is the base font's content
   * area (the same family: the same ascent and descent).
   */
  function fontRuns({font, text, lang, pieces, weights, selector}: any) {
    const collapsed = collapse(text), cp = [...collapsed];
    const spans = (Object.entries(pieces) as [string, string][]).map(([k, piece]) => {
      const part = collapse(piece), at = collapsed.indexOf(part);
      if (!part || at < 0 || collapsed.indexOf(part, at + 1) >= 0) fail(`${selector}: inline text ${JSON.stringify(piece)} must occur exactly once in the content`);
      const start = [...collapsed.slice(0, at)].length;
      return {k, start, end: start + [...part].length};
    }).sort((a, b) => a.start - b.start);
    for (let i = 1; i < spans.length; i++) if (spans[i].start < spans[i - 1].end) fail(`${selector}: overlapping inline pieces with a weight are not modeled`);
    // The runs: a weighted piece is a run of its own; the text between them is in the base font.
    const runs = [];
    let at = 0;
    for (const sp of spans.filter(sp => weights[sp.k] !== undefined)) { if (sp.start > at) runs.push({from: at, to: sp.start, font}); runs.push({from: sp.start, to: sp.end, font: {...font, weight: weights[sp.k]}}); at = sp.end; }
    if (at < cp.length) runs.push({from: at, to: cp.length, font});
    const shaped = runs.map(r => { const t = cp.slice(r.from, r.to).join(''), w = t ? shapeLine(r.font, t, lang) : 0, b = textBound(t, w); return {...r, text: t, w, b, slack: b - w + 1 / UNIT}; });
    // (narrower: the drift of every run, taken off each lower end.)
    const width = shaped.reduce((a, r) => a + r.w, 0), bound = shaped.reduce((a, r) => a + r.b, 0), spread = shaped.reduce((a, r) => a + r.slack, 0), narrower = shaped.reduce((a, r) => a + drift(r.font, r.text, lang), 0);
    const vertical = inlineBounds({font, text: collapsed, lang, inline: {x: [...collapsed].slice(spans[0].start, spans[0].end).join('')}}).x;
    const inline: Record<string, any> = {};
    for (const sp of spans) {
      const i = shaped.findIndex(r => sp.start >= r.from && sp.end <= r.to);
      if (i < 0) fail(`${selector}: inline piece ${sp.k} crosses a weighted run`);
      const r = shaped[i], before = shaped.slice(0, i), x0 = before.reduce((a, q) => a + q.w, 0), err = before.reduce((a, q) => a + q.slack, 0);
      const inner = cp.slice(r.from, sp.start).join(''), piece = cp.slice(sp.start, sp.end).join('');
      const s0 = x0 + (inner ? shapeLine(r.font, inner, lang) : 0), e0 = s0 + shapeLine(r.font, piece, lang), local = r.slack + 2 * scriptRuns(inner + piece) / UNIT;
      inline[sp.k] = {start: [s0 - err - local - narrower, s0 + err + local], end: [e0 - err - local - narrower, e0 + err + local], top: vertical.top, bottom: vertical.bottom};
    }
    return {width, bound, range: [Math.max(0, width - spread - narrower), bound], inline};
  }
  function inlineBounds({font, text, lang, inline, preserveSpaces = false}: any, offset?: number) {
    const collapsed = preserveSpaces ? text : collapse(text), out: Record<string, any> = {};
    const {info} = lookup(font);
    const typo = info.os2 && (info.os2.fsSelection & 128);
    const ascent = typo ? info.os2.typoAscender : info.ascent, descent = Math.abs(typo ? info.os2.typoDescender : info.descent);
    const area = (ascent + descent) / info.unitsPerEm * font.size, top = (font.lineHeight - area) / 2;
    // (Each right-to-left word is rounded on its own, measured in Chromium: one more unit a word, as in textBound.)
    const width = (value: string | null | undefined) => value ? shapeLine(font, value, lang) : 0, slack = (2 * scriptRuns(collapsed) + rtlWords(collapsed)) / UNIT, narrower = drift(font, collapsed, lang);
    for (const [selector, piece] of Object.entries(inline ?? {}) as [string, string][]) {
      const part = collapse(piece);
      const at = offset !== undefined ? [...collapsed].slice(0, offset).join('').length : collapsed.indexOf(part);
      if (!part || at < 0 || (offset === undefined && collapsed.indexOf(part, at + 1) >= 0) || collapsed.slice(at, at + part.length) !== part) fail(`${selector}: inline text ${JSON.stringify(piece)} must occur exactly once in the content`);
      const before = collapsed.slice(0, at), after = collapsed.slice(at + part.length), whole = width(collapsed);
      const starts = [width(before), whole - width(part + after)], ends = [width(before + part), whole - width(after)];
      out[selector] = {start: [Math.min(...starts) - slack - narrower, Math.max(...starts) + slack], end: [Math.min(...ends) - slack - narrower, Math.max(...ends) + slack],
        top: [top - 1, top + 1], bottom: [top + area - 1, top + area + 1]};
    }
    return out;
  }

  /** Rounded ascent and descent (px) of the font's content area, as Chromium positions a line's baseline. */
  function baselineMetrics(font: TextFontSpec) {
    const {info} = lookup(font);
    const typo = info.os2 && (info.os2.fsSelection & 128);
    const ascent = typo ? info.os2.typoAscender : info.ascent, descent = Math.abs(typo ? info.os2.typoDescender : info.descent);
    return {ascent: Math.round(ascent / info.unitsPerEm * font.size), descent: Math.round(descent / info.unitsPerEm * font.size)};
  }
  /**
   * The baseline metrics a text contract carries: the rounded ascent and descent at its size, and the font's own
   * vertical metrics (font units) with the weights they hold for. The core derives from them the strut of a box in the
   * same family at another px size. A variable font's wght axis serves every weight in its range, and its ascender and
   * descender (read at the default instance) hold for all of them unless they vary by instance: on the typo metrics
   * path (USE_TYPO_METRICS) an MVAR hasc or hdsc record moves them, and then only the default instance is covered.
   * (hhea's ascender and descender have no MVAR tags.) A static file covers its one weight.
   */
  const spaceAdvances = new Map();
  function contractBaseline(font: TextFontSpec) {
    const {info, entry, handle, axes} = lookup(font);
    const typo = info.os2 && (info.os2.fsSelection & 128);
    const axis = info.axes.find((a: { tag: string; min: number; default: number; max: number }) => a.tag === 'wght'), weight = entry.weight ?? 400;
    const varies = typo && axis && mvarTags(entry.data).some(tag => tag === 'hasc' || tag === 'hdsc');
    const key = JSON.stringify([handle, font.weight ?? 400]);
    if (!spaceAdvances.has(key) && !info.axes.some((a: { tag: string; min: number; default: number; max: number }) => a.tag === 'opsz')) {
      if (spaceAdvances.size >= 1024) spaceAdvances.clear();
      const space: any = shaper.shape(handle, ' ', info.unitsPerEm, axes, 'und', true);
      const advance = space.bounds?.advance_width;
      // Whole font units keep this advance scalable without rounding by the resolver.
      spaceAdvances.set(key, !space.error && !space.missing_codepoints?.length && Number.isSafeInteger(advance) && advance >= 0 && advance <= 65535 ? advance : undefined);
    }
    const spaceAdvance = spaceAdvances.get(key);
    return {...baselineMetrics(font), unitsPerEm: info.unitsPerEm, ascender: typo ? info.os2.typoAscender : info.ascent, descender: Math.abs(typo ? info.os2.typoDescender : info.descent),
      ...(spaceAdvance !== undefined ? {spaceAdvance} : {}),
      weights: !axis ? [weight, weight] : varies ? [axis.default, axis.default] : [axis.min, axis.max]};
  }

  /** Replace `text` box contracts with the core's derived size contracts. */
  // The slice widths are kept for one resolve (its plain and edge contracts, spacings and text runs), then dropped.
  let resolving = 0;
  function resolveBoxes(boxes = {}) {
    resolving++;
    try { return resolveBoxesIn(boxes); } finally { if (!--resolving) sliceCaches.clear(); }
  }
  function resolveBoxesIn(boxes: {}) {
    const out: Record<string, any> = {};
    for (const [selector, contract] of Object.entries(boxes) as [string, any][]) {
      // textRuns: one text contract per anonymous text block of a table cell.
      if ((contract as any)?.textRuns) { out[selector] = {...(contract as any), textRuns: (contract as any).textRuns.map((run: { text: { font: TextFontSpec; content: string }; wrap: string }, k: number) => resolveBoxes({[`${selector} text ${k}`]: run})[`${selector} text ${k}`])}; continue; }
      if (!(contract as any)?.text) { out[selector] = contract; continue; }
      const {text, ...rest}: any = contract;
      if (rest.minInlineSize !== undefined || rest.intrinsicBlockSize !== undefined || rest.minBlockSize !== undefined) fail(`${selector}: a text contract derives its own sizes`);
      if (rest.wrap !== undefined && !['nowrap', 'normal', 'anywhere', 'one-line'].includes(rest.wrap)) fail(`${selector}: wrap must be nowrap, normal, anywhere or one-line`);
      const {font} = text;
      if (font.letterSpacing !== undefined && (typeof font.letterSpacing !== 'number' || !Number.isFinite(font.letterSpacing) || Math.abs(font.letterSpacing) > 100)) fail(`${selector}: letterSpacing must be a px number`);
      if (font.letterSpacing && text.content === undefined) fail(`${selector}: letter-spacing is measured for fixed content; a character domain is not`);
      const fontContract = {family: font.family, size: font.size, lineHeight: font.lineHeight, ...(font.weight !== undefined ? {weight: font.weight} : {}), ...(font.letterSpacing ? {letterSpacing: font.letterSpacing} : {})};
      if (rest.wrap === 'normal' || rest.wrap === 'anywhere') {
        if (text.content === undefined) fail(`${selector}: wrapping is measured for fixed content; a character domain has no fixed line breaks`);
        // Atomic inline boxes ({atomic: [width, height], at}): U+FFFC placeholders in the content the lines are broken
        // over, their width extra advance at that character (checklist D3).
        const plainChars = [...collapse(text.content)];
        const wrapAtomics = Object.entries(text.inline ?? {}).filter(([, v]: any) => typeof v !== 'string' && v?.atomic !== undefined).map(([k, v]: any) => {
          if (!Array.isArray(v.atomic) || v.atomic.length !== 2 || !v.atomic.every((n: number) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 10_000) || !Number.isSafeInteger(v.at) || v.at < 0 || v.at > plainChars.length || v.text !== undefined) fail(`${selector}: inline ${k} must be {atomic: [width, height], at} with at from 0 to ${plainChars.length}`);
          return {k, w: v.atomic[0], h: v.atomic[1], at: v.at};
        }).sort((a, b) => a.at - b.at);
        let wrapContent = text.content;
        if (wrapAtomics.length) {
          const cps = [...plainChars];
          wrapAtomics.forEach((a: any, n) => { a.index = a.at + n; });
          for (const a of [...wrapAtomics].reverse()) cps.splice(a.at, 0, '\uFFFC');
          wrapContent = cps.join('');
          const {ascent, descent} = baselineMetrics(font), floorBase = ascent + Math.floor((font.lineHeight - ascent - descent) / 2);
          for (const a of wrapAtomics) if (a.h > floorBase) fail(`${selector}: inline ${a.k} is ${a.h}px tall, taller than the line's ascent (${floorBase}px): the line grows, by amounts browsers differ on`);
        }
        if (Object.values(text.inline ?? {}).some((v: any) => typeof v !== 'string' && v?.weight !== undefined && v?.edges !== undefined)) fail(`${selector}: an inline box with both a weight and edges in wrapping text is not modeled`);
        // Edges of inline boxes (checklist D3): added at the characters of each box; the line layout counts them.
        const pieceOf = (v: any) => typeof v === 'string' ? v : v?.text;
        const wrapWeights = Object.fromEntries(Object.entries(text.inline ?? {}).filter(([, v]: any) => typeof v !== 'string' && v?.weight !== undefined).map(([k, v]: any) => {
          if (!Number.isFinite(v.weight) || v.weight < 1 || v.weight > 1000 || typeof v.text !== 'string') fail(`${selector}: inline ${k} weight must be a number from 1 to 1000`);
          return [k, v.weight];
        }));
        const wrapEdges = Object.fromEntries(Object.entries(text.inline ?? {}).filter(([, v]: any) => typeof v !== 'string' && v?.weight === undefined && v?.atomic === undefined).map(([k, v]: any) => {
          if (!v || typeof v.text !== 'string' || !Array.isArray(v.edges) || v.edges.length !== 4 || !v.edges.every((n: number) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 10_000)) fail(`${selector}: inline ${k} must be a string or {text, edges: [margin-left, border+padding-left, border+padding-right, margin-right]}`);
          return [k, v.edges];
        }));
        let extraAt: any[] | undefined, weightAt: any[] | undefined;
        if (Object.keys(wrapWeights).length) {
          const collapsed = collapse(wrapContent);
          weightAt = new Array([...collapsed].length).fill(undefined);
          const spans = Object.entries(text.inline).filter(([, v]: any) => v?.atomic === undefined).map(([k, v]) => { const part = collapse(pieceOf(v)), at = collapsed.indexOf(part); if (!part || at < 0 || collapsed.indexOf(part, at + 1) >= 0) fail(`${selector}: inline text ${JSON.stringify(pieceOf(v))} must occur exactly once in the content`); const start = [...collapsed.slice(0, at)].length; return {k, start, end: start + [...part].length}; });
          for (const a of spans) for (const b of spans) if (a !== b && a.start < b.end && b.start < a.end && (wrapWeights[a.k] || wrapWeights[b.k])) fail(`${selector}: overlapping inline pieces with a weight are not modeled`);
          for (const sp of spans) if (wrapWeights[sp.k]) for (let i = sp.start; i < sp.end; i++) weightAt[i] = wrapWeights[sp.k];
        }
        if (wrapAtomics.length) { extraAt = new Array([...collapse(wrapContent)].length).fill(0); for (const a of wrapAtomics) extraAt[(a as any).index] = a.w; }
        if (Object.keys(wrapEdges).length) {
          const collapsed = collapse(wrapContent), cpl = [...collapsed].length;
          extraAt ??= new Array(cpl).fill(0);
          const spans = Object.entries(text.inline).filter(([, v]: any) => v?.atomic === undefined).map(([k, v]) => { const part = collapse(pieceOf(v)), at = collapsed.indexOf(part); if (!part || at < 0 || collapsed.indexOf(part, at + 1) >= 0) fail(`${selector}: inline text ${JSON.stringify(pieceOf(v))} must occur exactly once in the content`); const start = [...collapsed.slice(0, at)].length; return {k, start, end: start + [...part].length}; });
          for (const a of spans) for (const b of spans) if (a !== b && a.start < b.end && b.start < a.end && (wrapEdges[a.k] || wrapEdges[b.k])) fail(`${selector}: nested inline boxes with edges are not modeled`);
          for (const sp of spans) { const e = wrapEdges[sp.k]; if (!e) continue; extraAt[sp.start] += e[0] + e[1]; extraAt[sp.end - 1] += e[2] + e[3]; }
        }
        const overflowWrap = rest.wrap === 'anywhere' ? 'anywhere' : (text.overflowWrap ?? 'normal');
        if (rest.wrap === 'anywhere' && text.overflowWrap !== undefined && text.overflowWrap !== 'anywhere') fail(`${selector}: wrap anywhere measures overflow-wrap: anywhere`);
        // word-break: break-all (the measured Chromium pairs, breakOpportunities) moves the breaks inside words.
        const wordBreak = text.wordBreak ?? 'normal';
        if (!['normal', 'break-all'].includes(wordBreak)) fail(`${selector}: wordBreak must be normal or break-all`);
        // The contract for the text alone, and where it gives other counts, edgeContract: the same text with element
        // edges inside it (inline elements, generated content), whose lines may be fitted without the kerning across an
        // edge, and fit only from their bounds plus a unit per character after the first (breakLines edges). The engine
        // takes edgeContract for a box with inline elements.
        const contractFor = (edges: boolean) => {
          const lines = breakLines({font, text: wrapContent, overflowWrap, wordBreak, lang: text.lang, extra: extraAt, weightAt, edges});
          // The max-content width: the narrowest width at which the text takes one line (the profile's upper bound).
          const oneLine = lines.profile.find(entry => entry.lines === 1)?.atLeastInlineSize;
          // minInlineSize and maxInlineSize: the most a browser may take (breakLines intrinsic), and where it may take less,
          // intrinsicLow: the least (the engine checks a layout that depends on them at both).
          const {min, max} = lines.intrinsic, most = oneLine !== undefined ? Math.max(oneLine, max[1], min[1]) : undefined;
          const low = min[0] < min[1] || (most !== undefined && max[0] < most) ? {intrinsicLow: {minInlineSize: min[0], ...(most !== undefined ? {maxInlineSize: Math.min(max[0], most)} : {})}} : {};
          return {lines, contract: {...rest, minInlineSize: min[1], ...(most !== undefined ? {maxInlineSize: most} : {}), ...low, intrinsicBlockSize: lines.profile.map(entry => ({atLeastInlineSize: entry.atLeastInlineSize, blockSize: entry.lines === null ? null : entry.lines * font.lineHeight})),
            font: fontContract, textMetrics: {kind: 'lines', text: lines.text, width: lines.width, minContent: lines.minContent, overflowWrap, ...(wordBreak !== 'normal' ? {wordBreak} : {}), profile: lines.profile, ...(text.lang !== undefined ? {lang: text.lang} : {}),
              ...(text.inline ? {inline: wrappedInlineBounds({font, text: wrapContent, lang: text.lang, inline: Object.fromEntries(Object.entries(text.inline).filter(([, v]: any) => v?.atomic === undefined).map(([k, v]) => [k, pieceOf(v)])), lines, extraAt, edges: wrapEdges, weights: wrapWeights, atomics: wrapAtomics}), ...(extraAt ? {inlineEdges: wrapEdges} : {}), ...(weightAt ? {inlineWeights: wrapWeights} : {}), ...(wrapAtomics.length ? {inlineAtomics: Object.fromEntries(wrapAtomics.map(a => [a.k, [a.w, a.h]])), inlineAtomicPositions: Object.fromEntries(wrapAtomics.map((a: any) => [a.k, a.index]))} : {})} : {}), baseline: contractBaseline(font),
              // WCAG 1.4.12 text spacing: the same text with letter-spacing 0.12em and word-spacing 0.16em.
              spacedProfile: breakLines({font, text: wrapContent, overflowWrap, wordBreak, lang: text.lang, spacing: {letter: 0.12 * font.size, word: 0.16 * font.size}, extra: extraAt, weightAt, edges}).profile,
              kerning: lines.kerning, font: provenance(font), allowance: layoutAllowance.rule}}};
        };
        const plain = contractFor(false);
        // (Every text with more than one character may be set otherwise in items.)
        const edged = [...wrapContent].length > 1 ? contractFor(true) : null;
        // The edge measurement is kept wherever its sizes or line counts differ (its max-content width too: Today is
        // 43.078125px alone, up to 44.046875px in items); where none differ the plain contract says so (textMetrics.edges:
        // 'same'), and the engine takes it for a box with inline elements too, unlike a contract resolved before edges
        // were measured.
        const sizes = (c: BoxContract) => JSON.stringify([c.minInlineSize, c.maxInlineSize, c.intrinsicLow ?? null, c.intrinsicBlockSize, c.textMetrics!.profile, c.textMetrics!.spacedProfile]);
        out[selector] = !edged ? plain.contract : sizes(edged.contract) !== sizes(plain.contract) ? {...plain.contract, edgeContract: edged.contract}
          : {...plain.contract, textMetrics: {...plain.contract.textMetrics, edges: 'same'}};
        continue;
      }
      let metrics, width;
      if (text.inline !== undefined && text.content === undefined) fail(`${selector}: inline bounds need fixed content`);
      if (text.content !== undefined) {
        const measured: any = measureText({font, text: text.content, lang: text.lang});
        // Inline boxes with horizontal edges (checklist D3): {text, edges: [margin-left, border+padding-left,
        // border+padding-right, margin-right]} px. They add their edges to the line and move what follows.
        // Atomic inline boxes (checklist D3: an image or icon in the line): {atomic: [width, height], at: n}, n the
        // characters of the content before it. It widens the line by its width; sitting on the baseline, it must be no
        // taller than the line's ascent (else the line grows, by amounts browsers differ on).
        const atomics = Object.fromEntries(Object.entries(text.inline ?? {}).filter(([, v]: any) => typeof v !== 'string' && v?.atomic !== undefined).map(([k, v]: any) => {
          const len = [...collapse(text.content)].length;
          if (!Array.isArray(v.atomic) || v.atomic.length !== 2 || !v.atomic.every((n: number) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 10_000) || !Number.isSafeInteger(v.at) || v.at < 0 || v.at > len || v.text !== undefined) fail(`${selector}: inline ${k} must be {atomic: [width, height], at} with at from 0 to ${len}`);
          return [k, v];
        }));
        const pieces = Object.fromEntries(Object.entries(text.inline ?? {}).filter(([k]) => !atomics[k]).map(([k, v]: any) => [k, typeof v === 'string' ? v : v?.text]));
        // Inline boxes in another weight of the same family and size (checklist D3): {text, weight}. The line is the
        // sum of its font runs (browsers shape each run on its own), each with its own allowance.
        const weights = Object.fromEntries(Object.entries(text.inline ?? {}).filter(([, v]: any) => typeof v !== 'string' && v?.weight !== undefined).map(([k, v]: any) => {
          if (!Number.isFinite(v.weight) || v.weight < 1 || v.weight > 1000) fail(`${selector}: inline ${k} weight must be a number from 1 to 1000`);
          return [k, v.weight];
        }));
        const runs = Object.keys(weights).length ? fontRuns({font, text: text.content, lang: text.lang, pieces, weights, selector}) : null;
        if (runs) { measured.width = runs.width; measured.bound = runs.bound; measured.range = runs.range; }
        const edges = Object.fromEntries(Object.entries(text.inline ?? {}).filter(([, v]: any) => typeof v !== 'string' && v?.edges !== undefined).map(([k, v]: any) => {
          if (!v || typeof v.text !== 'string' || !Array.isArray(v.edges) || v.edges.length !== 4 || !v.edges.every((n: number) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 10_000)) fail(`${selector}: inline ${k} must be a string or {text, edges: [margin-left, border+padding-left, border+padding-right, margin-right]}`);
          return [k, v.edges];
        }));
        const extra = Object.values(edges).flat().reduce((a: any, b: any) => a + b, 0) + (Object.values(atomics).reduce((a, v: any) => a + v.atomic[0], 0) as any);
        width = measured.bound + extra;
        let inline = text.inline ? (runs ? runs.inline : Object.keys(pieces).length ? inlineBounds({font, text: text.content, lang: text.lang, inline: pieces}) : {}) : null;
        const placed = Object.entries(atomics).sort((a, b) => (a[1] as any).at - (b[1] as any).at);
        if (inline && placed.length) {
          if (runs || Object.keys(edges).length) fail(`${selector}: atomic inline boxes together with weights or edges are not modeled`);
          const {ascent, descent} = baselineMetrics(font), half = (font.lineHeight - ascent - descent) / 2;
          // The baseline from the line's top: ascent + half-leading, which browsers round differently (17 or 17.5px).
          const baseline = [ascent + Math.floor(half), ascent + Math.ceil(half)];
          const textLang = text.lang;
          const cps = [...measured.text], cuts = [0, ...placed.map(([, atom]: any) => atom.at), cps.length];
          const languages = languagesFor(font, codepoints(measured.text), text.lang);
          const measureRun = (run: string) => {
            const widths = languages.map(language => run ? shapeLine(font, run, language) : 0);
            const slack = 2 * scriptRuns(run) / UNIT;
            const narrower = Math.max(...languages.map(language => drift(font, run, language)));
            return {width: run ? shapeLine(font, run, text.lang) : 0,
              low: Math.max(0, Math.min(...widths) - slack - narrower),
              high: Math.max(...widths.map(w => textBound(run, w)))};
          };
          // An atomic box interrupts shaping. For example, A and V either side of an icon do not kern together.
          // The ranges include the advance of each text run and the known width of each intervening box.
          let low = 0, high = 0;
          measured.width = 0;
          const segments = cuts.slice(1).map((end, i) => {
            const start = cuts[i], text = cps.slice(start, end).join(''), segment = {start, end, text, low, high};
            const m = measureRun(text);
            low += m.low;
            high += m.high;
            measured.width += m.width;
            const atom = placed[i];
            if (atom) {
              const [key, {atomic: [w, h]}]: any = atom;
              if (h > baseline[0]) fail(`${selector}: inline ${key} is ${h}px tall, taller than the line's ascent (${baseline[0]}px): the line grows, by amounts browsers differ on`);
              inline![key] = {start: [low, high], end: [low + w, high + w], top: [baseline[0] - h, baseline[1] - h], bottom: [baseline[0], baseline[1]]};
              low += w;
              high += w;
            }
            return segment;
          });
          measured.bound = high - extra;
          measured.range = [low - extra, high - extra];
          width = high;
          for (const [k, piece] of Object.entries(pieces) as [string, string][]) {
            const at = [...measured.text.slice(0, measured.text.indexOf(collapse(piece)))].length, end = at + [...collapse(piece)].length;
            const segment = segments.find(s => s.start <= at && end <= s.end);
            if (!segment) fail(`${selector}: an atomic inline box inside the inline piece ${k} is not modeled`);
            const {text, low, high}: any = segment;
            const bounds = inlineBounds({font, text, lang: textLang, inline: {[k]: piece}, preserveSpaces: true}, at - segment!.start)[k];
            inline[k] = {...bounds, start: [bounds.start[0] + low, bounds.start[1] + high], end: [bounds.end[0] + low, bounds.end[1] + high]};
          }
        }
        if (inline && Object.keys(edges).length) {
          // Each box moves by the edges of the boxes before it (and its own left margin); its border box spans its own
          // border and padding. Overlapping (nested) pieces with edges are not modeled.
          const order = Object.entries(inline).sort((a, b) => (a[1] as any).start[0] - (b[1] as any).start[0]);
          for (let i = 1; i < order.length; i++) if ((order[i][1] as any).start[0] < (order[i - 1][1] as any).end[1] && (edges[order[i][0]] || edges[order[i - 1][0]])) fail(`${selector}: nested inline boxes with edges are not modeled`);
          let before = 0;
          inline = Object.fromEntries(order.map(([k, b]) => {
            const [ml, bl, br, mr] = edges[k] ?? [0, 0, 0, 0], shift = before + ml;
            before += ml + bl + br + mr;
            return [k, {...b, start: b.start.map((v: number) => v + shift), end: b.end.map((v: number) => v + shift + bl + br)}];
          }));
        }
        // Firefox's width (ua: 'firefox'), for a line with no inline pieces (where those fall is measured in Chromium).
        const engines = measured.firefox && !text.inline ? {engines: {firefox: {width: measured.firefox.width, bound: measured.firefox.bound}}} : {};
        metrics = {kind: 'content', text: measured.text, width: measured.width + extra, baseline: contractBaseline(font), ...engines, ...(inline ? {inline, lineWidth: measured.range.map((v: number) => v + extra), ...(Object.keys(edges).length ? {inlineEdges: edges} : {}), ...(runs ? {inlineWeights: weights} : {}), ...(Object.keys(atomics).length ? {inlineAtomics: Object.fromEntries(placed.map(([k, v]: any) => [k, v.atomic])), inlineAtomicPositions: Object.fromEntries(placed.map(([k, v]: any, i) => [k, v.at + i]))} : {})} : {})};
      } else {
        const domain = domainBounds({font, characters: text.characters, maxLength: text.maxLength, lang: text.lang});
        width = domain.bounds.at(-1);
        const {firefox, ...figures} = domain;
        metrics = {kind: 'domain', ...figures, ...(firefox ? {engines: {firefox}} : {})};
      }
      // one-line: the text is expected to fit on one line whatever white-space allows (measured as unwrapped).
      out[selector] = {...rest, minInlineSize: width, maxInlineSize: width, intrinsicBlockSize: font.lineHeight, wrap: rest.wrap === 'one-line' ? 'one-line' : 'nowrap', font: fontContract,
        textMetrics: {...metrics, ...(text.lang !== undefined ? {lang: text.lang} : {}), font: provenance(font), allowance: metrics.kind === 'domain' ? domainAllowance : layoutAllowance.rule}};
    }
    return out;
  }

  const resolveOptions = (options: any) => ({...options, boxes: resolveBoxes(options.boxes)});
  /**
   * Analyse with ::before/::after text included in the measured content: `analyze(options)` runs the layout analysis
   * (e.g. options => analyzeHTML(html, options)). A first pass reports the generated text of each leaf (generatedText);
   * a text contract with fixed content whose leaves all generate the same text gets it added (before + content +
   * after) and the page is analysed again. Generated text that differs between the boxes or conditions of a contract
   * is left out, so those leaves stay Unknown.
   */
  function withGeneratedText(analyze: any, options: any) {
    const first = analyze(resolveOptions(options));
    const generated = first.generatedText ?? [];
    if (!generated.length) return first;
    const boxes = {...options.boxes};
    let changed = false;
    const merged = new Set();
    for (const selector of new Set(generated.map((g: { path: string; box: string; selector: string; kind: string; text: string }) => g.selector).filter(Boolean))) {
      const contract = boxes[selector! as any], rows = generated.filter((g: { path: string; box: string; selector: string; kind: string; text: string }) => g.selector === selector);
      if (!contract?.text || typeof contract.text.content !== 'string') continue;
      const one = (kind: string) => { const texts = new Set(rows.filter((g: { path: string; box: string; selector: string; kind: string; text: string }) => g.kind === kind).map((g: { path: string; box: string; selector: string; kind: string; text: string }) => g.text)); return texts.size > 1 ? null : [...texts][0] ?? ''; };
      const before = one('before'), after = one('after');
      if (before === null || after === null) continue;
      boxes[selector! as any] = {...contract, text: {...contract.text, content: before + contract.text.content + after}};
      if (before || after) merged.add(selector);
      changed = true;
    }
    if (!changed) return first;
    // Generated text is a text item of its own: wrapping text with it is measured for element edges (edgeContract).
    const resolved = resolveOptions({...options, boxes});
    for (const selector of merged) if (resolved.boxes[selector! as any]?.edgeContract) resolved.boxes[selector! as any] = resolved.boxes[selector! as any].edgeContract;
    return analyze(resolved);
  }
  return {measureText, domainBounds, breakLines, resolveBoxes, resolveOptions, withGeneratedText} as TextMetrics;
}

