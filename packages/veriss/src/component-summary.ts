// ADR-0031 stage 1: a component's summary, inferred from its analysis on its own. host is judged over the inline width a
// parent allocates to the root (h); the analysis is over the viewport's width (v), and h = v + c where the width the root
// is placed in is v + c in every state. Ends are exact rationals, as the analysis gives them.
import {q, add, sub, mul, div, cmp, exact, decimal as exactDecimal, contains, cells, midpoint, serializeRange, intersect, integerIn} from './layout/linear.ts';
import postcss from 'postcss';
import {reportStatus} from './layout/engine.ts';
import {flattenNesting} from './layout/nesting.ts';
import {parseColor, opaqueValue} from './color/index.ts';
import {placeholderTags, paintsOnly} from './layout/placeholders.ts';
import type {PlacementFacts, LayoutAffine, LayoutBoxContract, LayoutDiagnostic, LayoutRange, LayoutSummary} from './layout-contracts.ts';
import type {Rational} from './layout/linear.ts';
import type { Finding, SizeRow } from './layout/types.ts';
import type { Range, SerializedRange } from './layout/linear.ts';
import type { SerializedExpression } from './layout/region.ts';

/** ADR-0031: what a parent needs of a component analysed on its own, without its source. Plain JSON. */
export interface ComponentSummary {
  version: 1; kind: 'summary';
  component: string; file: string;
  /** sha256 of the inputs (source, analysis options, CSS, the summary's own content and the dependencies' fingerprints). */
  fingerprint: string;
  /** The inline widths (CSS px) a parent may allocate to the root, judged over every state. */
  host: {
    analyzed: LayoutRange;
    verified: LayoutRange[];
    violated: (LayoutRange & { reason: SummaryReason })[];
    unknown: (LayoutRange & { reason: SummaryReason })[];
  };
  /** The accessibility findings, by host width (one without a range at every width); out of host, which is the
   * layout's alone. A parent reports a violation here as the child's only for a contrast and a target size; any other
   * may depend on where the child is placed, and is U_A11Y_CHILD (Unknown) there. */
  accessibility: {
    analyzed: LayoutRange;
    verified: LayoutRange[];
    violated: (LayoutRange & { reason: SummaryReason })[];
    unknown: (LayoutRange & { reason: SummaryReason })[];
  };
  /** fills: the root's border box is the allocated width wherever it is not violated (block-level, auto width, no inline margins). */
  /** inherits: the inherited values (layout-relevant inherited properties and lang) the root took where the summary was
   * made; null where they were not known or differed between states. A parent that gives other values is Unknown. */
  /** listItems: false where no box of the component is or may be a list item (no li, summary, display: list-item, child
   * component or children passed): then the list style (list-style-type, list-style-position) a parent gives is not a
   * difference. */
  /** block: the root's height at each host width (h), from the analysis with block sizing; with slotHeights, for each range
   * of the children's height s too (height = coefficient × h + constant + children × s). null without that analysis. */
  /** intrinsic: the root's min-content and max-content widths (null where not known); children: it renders children,
   * which change them. null without those analyses. */
  /** gridItem: the declarations that make the root lay out otherwise as the only item of a grid cell than in block flow
   * (empty: none); null where no root was placed. */
  root: { display: string; fills: boolean; inherits: Record<string, string> | null; listItems?: boolean; gridItem?: string[] | null; block: SummaryBlockPiece[] | null; intrinsic: { min: string | null; max: string | null; children: boolean } | null;
    /** The custom properties it, its children and what is passed to its slots take from where the root is put, with the
     * value they had where the summary was made (null: not set; false: not known, or it differed between states).
     * layout: whether one may move a box; else it only paints. */
    custom?: Record<string, CustomRead>;
    /** What its text's contrast was judged against: null where not known (made without the accessibility checks). */
    paint: SummaryPaint | null };
  /** The elements it and its children render, and the rules it was analysed with (ADR-0031 stage 5): a parent finds the
   * rules that may style them otherwise than where the summary was made. rules: null where made without the CSS. */
  markup: { elements: { tag: string; classes: string[] }[]; rules: CssRule[] | null;
    /** The keys of the rules that may style other components' elements (a scoped stylesheet's own do not); absent: all. */
    reaching?: string[] };
  /** What its own check cannot see of where it is placed: its small targets, and the boxes that reach outside its root,
   * over every state and width; null where not known (made without the accessibility checks or block sizing). */
  placement?: PlacementFacts | null;
  /** The ids it and its children render; always: in every state. */
  ids?: SummaryId[];
  /** Where the component renders children (ADR-0031 stage 3; empty until then). */
  slots: SummarySlot[];
  assumptions: string[];
  dependencies: SummaryDependency[];
}
export type SummaryBlockPiece = LayoutRange & ({ size: { coefficient: string; constant: string; children?: string }; childrenHeight?: LayoutRange } | { reason: SummaryReason & { message?: string } });
export interface SummaryReason {
  code: string; box: string; path?: string; line?: number;
  /** The state's choices, as the adapter gives them. */
  choices?: Record<string, string | number | boolean | null>;
}
export interface SummaryId { id: string; always: boolean }
export interface CustomRead { value: string | null | false; layout: boolean }
export interface SummaryBackdrop { layers: { background: string; image: string; opacity: string; filter: string; position: string; unmodeled?: true }[]; opaque: boolean; hazard: boolean }
export interface SummaryPaint { independent: boolean; backdrop: SummaryBackdrop; color: string; canvas: 'default' | null }
export interface SummarySlot {
  /** 'children' for the default slot ({children}, Vue's <slot>), else the slot's name (ADR-0031 stage 5). */
  name: string; path: string;
  inline: (LayoutRange & { size: LayoutAffine })[];
  sizedByContent: boolean;
  /** 'grid' where the children are an item of a grid there: they take the cell of the box that stands for them. */
  item?: 'grid';
  /** The inherited values the children get at the slot (from its ancestors in the component); null where not known. */
  inherits: Record<string, string> | null;
  /** Whether every state of the component renders it. */
  always?: boolean;
  /** The custom properties the component sets on the slot's ancestors, and their values at the slot. */
  custom?: Record<string, string | null | false>;
  /** What lies behind the box for the children (the children's contrast is judged against it); null where not known. */
  paint: { backdrop: SummaryBackdrop; color: string; canvas: 'default' | null; hazard: boolean } | null;
}
export interface SummaryDependency { component: string; file: string; fingerprint: string }
/** One analysed state: an adapter's state ({choices, report}) or a bare report. */
export interface SummaryState { choices?: SummaryReason['choices']; report: LayoutSummary }
/**
 * An analysis of one component: the shape adapter-core's analyzeStates returns, or a list of reports.
 * host: the adapter placed the root at an allocated width of [min, max] in place of the viewport, after it found the CSS
 * independent of the viewport (adapter-core's `host` option or an authored `host: fill <min>px <max>px`).
 */
export type SummaryInput = readonly LayoutSummary[] | {
  states: readonly SummaryState[];
  unknowns?: readonly { code?: string; message: string; box?: string }[];
  coverage?: { assumptions?: readonly string[] };
  /** All the CSS the states were analysed with (analyzeStates gives it): the summary keeps its rules (markup.rules). */
  analyzedCSS?: string;
  /** The CSS whose rules may style other components' elements, where a scope says (Svelte's :global rules and the page's). */
  reachCSS?: string;
  host?: { mode: string; min?: number; max?: number };
};
export interface InferSummaryOptions {
  component?: string;
  file?: string;
  /** The component's source text: part of the fingerprint. */
  source?: string;
  /** The analysis options: part of the fingerprint. */
  options?: unknown;
  /**
   * All the CSS the analysis read (page, reset and component). Where the input has no host range, it shows the CSS does
   * not depend on the viewport, so the viewport's width may stand for the host's; without either, every width is Unknown.
   */
  css?: string | undefined;
  dependencies?: readonly SummaryDependency[];
  /** The same component analysed with block sizing (its heights; ADR-0031 "子の高さ"). */
  blocks?: SummaryInput;
  /** The elements its children render (their summaries' markup.elements): a rule of a parent may reach them too. */
  markup?: { elements?: readonly { tag: string; classes: string[] }[] };
  /** The same component analysed with veriss-adapter-core's intrinsic option at min-content and max-content. */
  intrinsic?: { min: SummaryInput; max: SummaryInput };
}
/** A style rule, one per complex selector; key names it with its conditions and declarations. */
export interface CssRule { selector: string; key: string }
export interface ChildPlacement {
  name: string; summary: ComponentSummary; path: string | null; line?: number;
  /** The summary of the markup the parent passes as children (its host: the slot's width), checked at slot(a(v)). */
  content?: ComponentSummary;
  /** The summaries of the markup passed to each slot by its name ('children': the default one); content stands for {children}. */
  contents?: Record<string, ComponentSummary>;
  /** The heights given to the child's placeholder (blockProfile): a tag given another height is Unknown on the block axis. */
  heights?: { atLeastInlineSize: number; blockSize: number }[];
  /** The selectors of the parent's rules that may style the child's elements otherwise than in its summary: U_SUMMARY_SCOPE. */
  reach?: readonly string[];
  /** The same for the children passed (through the child's markup, or the child's own rules). */
  contentReach?: readonly string[];
}
/** A finding of a parent about a child: E_LAYOUT_CHILD_HOST, U_LAYOUT_CHILD_HOST or U_LAYOUT_CHILD_SIZE. */
export interface ChildHostDiagnostic extends LayoutDiagnostic {
  child: string; line?: number;
  witness?: LayoutDiagnostic['witness'] & { allocated: number; allocatedExact: string };
  /** The child's reason at the allocated width: its summary's identity, the code and box there, and the host range.
   * For children the parent passes: the reason in the passed markup, and the child's slot they were checked in. */
  via?: (SummaryReason & Partial<SummaryDependency> & { host: LayoutRange; slot?: SummaryDependency & { name: 'children'; path: string } })[];
}
/** What the children passed must fit: the slot's width on a viewport range. */
export interface SlotObligation { code: 'OBLIGATION'; severity: 'info'; box: '{children}'; path: string; slot: 'children'; line?: number; range: LayoutRange; size: LayoutAffine; message: string }


/** Whether CSS reads the viewport (@media, viewport units, position: fixed): then a host's width is not the viewport's. */
export const viewportDependent = (css: string): boolean => /@media\b|(?:^|[^\w-])\d*\.?\d+[sld]?v(?:w|h|i|b|min|max)\b|position\s*:\s*fixed/i.test(css);

// Where a layout's inline axis or a box's height may follow the viewport's (or a container's) height: the text of the
// CSS (and the markup's style attributes) is read, so a mention is enough, and where it cannot be told whether one
// applies it counts. The reason, or null. (ADR-0031, the block axis.)
const heightRoutes = [
  [/\d(?:[sld]?v(?:h|b|min|max)|cq(?:h|b|min|max))\b/i, 'a length relative to the viewport\'s or a container\'s height (vh, vb, vmin, vmax, cqh, …)'],
  [/aspect-ratio/i, 'an aspect ratio (aspect-ratio) sizes a width from a height'],
  [/writing-mode\s*:\s*(?!\s*horizontal-tb\s*[;}"'!])/i, 'a writing mode other than horizontal-tb turns the inline axis vertical'],
  [/@(?:media|container)[^{]*\b(?:height|block-size|orientation)\b/i, 'a media or container query reads a height'],
  [/(?<![-\w])column(?:s|-count|-width)\s*:/i, 'a multi-column layout lays out by its height'],
  [/::-webkit-scrollbar/i, 'a custom scrollbar takes width where a box overflows its height'],
  [/(?:^|[\s;{"'])(?:min-|max-)?(?:height|block-size)\s*:[^;}]*(?:%|stretch|fill-available)/i, 'a height in % (or stretch) of a box the block sizing sizes, which a replaced element\'s width can follow'],
];
const replacedElement = /<(?:img|video|canvas|svg|iframe|object|embed|picture)\b/i;
/** Why the layout may follow the viewport's height (a scrollbar profile with a width counts too), or null. */
export function heightDependent(css: string, html: string = '', {scrollbars}: { scrollbars?: readonly { inlineSize: number; thinInlineSize?: number }[] } = {}): string | null {
  if ((scrollbars ?? []).some(p => p.inlineSize > 0 || p.thinInlineSize! > 0)) return 'a scrollbar profile with a width: a box (or the page) that overflows its height shows a scrollbar that narrows it';
  const text = `${css}\n${html}`;
  for (const [pattern, why] of heightRoutes) if ((pattern as any).test(text) && (!(why as any).startsWith('a height in %') || replacedElement.test(html))) return why as any;
  return null;
}

// The analysis writes a rational as n or n/d (minExact, coefficient); a decimal (a host inset) is read by q().
const rational = (text: string) => { const [n, d] = String(text).split('/'); return d === undefined ? q(n) : div(q(n), q(d)); };
const zero = {n: 0n, d: 1n}, one = {n: 1n, d: 1n};
const range = (r: LayoutRange | SerializedRange): Range => ({min: rational(r.minExact), max: rational(r.maxExact), minInclusive: r.minInclusive, maxInclusive: r.maxInclusive});
const shift = (r: Range, c: Rational) => ({...r, min: add(r.min, c), max: add(r.max, c)});
const affine = (x: LayoutAffine) => ({a: rational(x.coefficient), b: rational(x.constant), h: rational(x.heightCoefficient ?? '0')});
const same = (x: { a: Rational; b: Rational; h: Rational; }, y: { a: Rational; b: Rational; h: Rational }) => cmp(x.a, y.a) === 0 && cmp(x.b, y.b) === 0 && cmp(x.h, y.h) === 0;
const pageBox = (label: string) => /^(?:html|body)(?:@|$)/.test(String(label));

function normalize(analysis: any) {
  if (Array.isArray(analysis)) return {states: analysis.map(report => ({report})), unknowns: [], assumptions: [], host: null};
  return {states: analysis.states ?? [], unknowns: analysis.unknowns ?? [], assumptions: analysis.coverage?.assumptions ?? [], host: analysis.host ?? null, analyzedCSS: typeof analysis.analyzedCSS === 'string' ? analysis.analyzedCSS : null, reachCSS: typeof analysis.reachCSS === 'string' ? analysis.reachCSS : null, slotHeights: Boolean(analysis.slotHeights)};
}

// The component root: the box the page places (an authored host's, or the one box at the top below html and body).
// ADR-0031 stage 5: the elements a component renders (their tags and classes, from every state, with those its own
// children render: given as markup.elements) and the rules of the CSS it was analysed with (markup.rules, from css;
// null without it), which a parent reads to find the rules that may style them otherwise than in this analysis.
const markupTags = new Set(['html', 'body', 'veriss-child', 'veriss-slot']);
// (reaching: the keys of the rules that may style elements of other components, where the analysis says which: a
// scoped stylesheet's own rules do not. Without it, every rule may.)
function markupOf(input: any, given: { elements?: readonly { tag: string; classes: string[]; }[]; } | undefined, css: string, reachCSS: string) {
  const seen = new Map<string, { analysedWith?: any; tag: any; classes: any; }>();
  for (const e of [...input.states.flatMap((st: { choices?: { wide?: boolean }; report: LayoutSummary }) => (st.report?.elements ?? []).filter((e) => !e.variant && !markupTags.has(e.tag)).map((e: { path: string; tag: string; classes: string[]; owner: string }) => ({tag: e.tag, classes: [...(e.classes ?? [])].filter(c => !/^__(?:text|child|slot)\d+$|^__slotname-/.test(c)).sort()}))), ...(given?.elements ?? []), ...input.states.flatMap((st: any) => st.report?.childElements ?? [])])
    seen.set(JSON.stringify([e.tag, e.classes, e.analysedWith ?? null]), {tag: e.tag, classes: e.classes, ...(e.analysedWith ? {analysedWith: e.analysedWith} : {})});
  return {elements: [...seen.values()].sort((a, b) => JSON.stringify(a) < JSON.stringify(b) ? -1 : 1), rules: typeof css === 'string' ? [...new Map(cssRules(css).map(r => [r.key, r])).values()] : null,
    ...(typeof reachCSS === 'string' ? {reaching: [...new Set(cssRules(reachCSS).map(r => r.key))].sort()} : {})};
}
/**
 * The style rules of a stylesheet, one per complex selector: {selector, key}. key names the rule with its conditions
 * (the at-rules around it) and its declarations, so that two stylesheets holding the same rule give it the same key.
 */
export function cssRules(css: string): CssRule[] {
  // Read as the engine reads it: nested rules flattened (CSS Nesting), each under the at-rules around it.
  let root;
  try { root = flattenNesting(postcss.parse(String(css ?? ''))); } catch {
    // (CSS the analysis cannot read may style anything: one rule that may reach every element.)
    return [{selector: '*', key: sha256(JSON.stringify(['unreadable', String(css ?? '')])).slice(0, 16)}];
  }
  const out: { selector: string; key: string }[] = [];
  root.walkRules((rule: import('postcss').Rule) => {
    const context = [];
    for (let p = rule.parent; p && p.type !== 'root'; p = p.parent) if (p.type === 'atrule') context.unshift(`@${p.name} ${p.params}`.trim());
    if (context.some(c => /^@(?:-\w+-)?keyframes\b/i.test(c))) return;
    const declarations = (rule.nodes ?? []).filter((n) => n.type === 'decl').map((d) => `${d.prop}:${d.value}${d.important ? '!important' : ''}`).join(';');
    for (const selector of splitSelectors(rule.selector)) out.push({selector, key: sha256(JSON.stringify([context, selector, declarations])).slice(0, 16)});
  });
  return out;
}
// A selector list split at the commas outside parentheses and brackets.
export function splitSelectors(list: string): string[] {
  const out = [];
  let depth = 0, begin = 0, quote = null;
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (quote) { if (c === '\\') i++; else if (c === quote) quote = null; continue; }
    if (c === '"' || c === "'") quote = c;
    else if (c === '\\') i++;
    else if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') depth--;
    else if (c === ',' && depth === 0) { out.push(list.slice(begin, i).trim()); begin = i + 1; }
  }
  out.push(list.slice(begin).trim());
  return out.filter(Boolean);
}

// The accessibility findings (ADR-0031 "accessibility"): out of the host verdicts, in a column of their own.
const a11yCode = (code: string) => /^[EUW]_A11Y_/.test(String(code ?? ''));
// (A finding about the colours of a placeholder's text: the text is the placeholder's, its colours the child's own check's.)
const placeholderOnly = (d: LayoutDiagnostic) => /CONTRAST/.test(d.code);

// ADR-0031, a child's contrast: what its text was measured against where its summary was made. The layers behind a box
// as its contrast reads them (color/index.ts backdrop): from the innermost out to the first opaque background, without
// the ones that change nothing (no background, opacity 1, no filter, not positioned); hazard: a layer further out has
// an opacity, a filter or a rule the analysis cannot read, which the contrast reads too.
const hazardous = (l: any) => !opaqueValue(l.opacity) || (l.filter ?? 'none') !== 'none' || Boolean(l.paintUnmodeled);
function backdropOf(layers: any) {
  const kept = [];
  let hazard = false, opaque = false;
  for (const l of [...layers].reverse()) {
    if (opaque) { hazard ||= hazardous(l); continue; }
    const c = parseColor(String(l.backgroundColor).toLowerCase() === 'currentcolor' ? l.color : l.backgroundColor);
    if (!(c && c.a === 0 && l.backgroundImage === 'none' && !hazardous(l) && l.position === 'static'))
      kept.push({background: c ? `rgba(${c.r}, ${c.g}, ${c.b}, ${c.a})` : String(l.backgroundColor), image: l.backgroundImage, opacity: opaqueValue(l.opacity) ? '1' : String(l.opacity), filter: l.filter ?? 'none', position: l.position, ...(l.paintUnmodeled ? {unmodeled: true} : {})});
    if (c && c.a >= 1) opaque = true;
  }
  return {layers: kept, opaque, hazard};
}
// A color declaration that reads the inherited color (currentcolor, inherit, a relative color, a variable).
const readsInheritedColor = (css: string | undefined) => /(?:^|[;{\s])color\s*:[^;}]*(?:currentcolor|inherit|unset|revert|color-mix|\bfrom\b|var\()/i.test(String(css ?? ''));
// The paint a component's markup assumed, from every state (report.paintContext, made with the accessibility checks):
// {independent, backdrop, color, canvas}, or null where it is not known. independent: every root paints an opaque
// background of its own (no image, opacity or filter), sets a color other than the one it inherits, and has no
// positioned box (which could paint outside it); then its text does not read what lies behind it or its inherited color.
function paintOf(input: any, css: string | undefined) {
  let out = null;
  for (const {report} of input.states) {
    const ctx = report?.paintContext, body = ctx?.find((x: any) => x.tag === 'body');
    if (!body || body.varied) return null;
    const roots = ctx.filter((x: any) => x.path.split('/').slice(0, -1).join('/') === body.path && x.tag !== 'body');
    if (roots.some((x: any) => x.varied)) return null;
    const color = body.own.color, positioned = (report.sizes ?? []).some((row: any) => roots.some((x: any) => row.path === x.path || row.path.startsWith(`${x.path}/`)) && row.position && row.position !== 'static');
    const independent = roots.length > 0 && !positioned && !readsInheritedColor(css) && roots.every(({own}: any) => parseColor(own.backgroundColor)?.a! >= 1 && own.backgroundImage === 'none' && !hazardous(own) && own.color !== color);
    const entry = {independent, backdrop: backdropOf(body.behind), color, canvas: report.paintCanvas ?? null};
    if (out && JSON.stringify({...out, independent: true}) !== JSON.stringify({...entry, independent: true})) return null;
    out = out ? {...entry, independent: out.independent && entry.independent} : entry;
  }
  return out;
}
// What lies behind a placeholder (a child's tag, or the box for the children) in a report: {backdrop, color, canvas,
// hazard (any layer behind it with an opacity, filter or unreadable rule)}, or null.
function paintAt(report: LayoutSummary, path: string | null) {
  const x = report.paintContext?.find((e) => e.path === path);
  if (!x || x.varied || !x.behind!.length) return null;
  return {backdrop: backdropOf(x.behind), color: x.behind!.at(-1)!.color, canvas: report.paintCanvas ?? null, hazard: x.behind!.some(hazardous)};
}
// Why an assumed paint (paintOf) does not hold at a place (paintAt), or null where it does.
function paintDifference(assumed: SummaryPaint | null, here: any) {
  if (assumed === undefined) return null; // (a summary made before paints were recorded: its findings stand as they are)
  if (!assumed) return 'its summary does not know what lay behind its text where it was made (it was made without the accessibility checks, or that differed)';
  if (!here) return 'what lies behind it here is not known';
  if (assumed.independent) return here.hazard ? 'an opacity, a filter or a rule the analysis cannot read lies behind it here' : null;
  const out = [];
  if (JSON.stringify(assumed.backdrop) !== JSON.stringify(here.backdrop)) out.push(`the background behind it is ${describe(here.backdrop)} here, ${describe(assumed.backdrop)} in its summary`);
  if (assumed.color !== here.color) out.push(`it inherits color ${here.color} here, ${assumed.color} in its summary`);
  if (assumed.canvas !== here.canvas) out.push(`the canvas is ${here.canvas ?? 'not assumed'} here, ${assumed.canvas ?? 'not assumed'} in its summary`);
  return out.length ? out.join('; ') : null;
}
const describe = (b: any) => b.layers.length ? b.layers.map((l: any) => `${l.background}${l.image !== 'none' ? ` ${l.image}` : ''}${l.opacity !== '1' ? ` at opacity ${l.opacity}` : ''}${l.filter !== 'none' ? ` filtered` : ''}${l.position !== 'static' ? ` (${l.position})` : ''}`).join(' over ') + (b.opaque ? '' : ' over the canvas') : 'the canvas';

function rootOf(report: any) {
  if (report.hosts?.length === 1) return report.hosts[0].path;
  const rows = (report.sizes ?? []).filter((s: SizeRow) => !pageBox(s.box));
  if (!rows.length) return null;
  const depth = (p: string) => p.split('/').length, least = Math.min(...rows.map((s: SizeRow) => depth(s.path)));
  const paths = [...new Set(rows.filter((s: SizeRow) => depth(s.path) === least).map((s: SizeRow) => s.path))];
  return paths.length === 1 ? paths[0] : undefined;
}

// A check's slack (available - required) at host width h: < 0 fails. Where it depends on the viewport's height, it is
// decided only when it has the same sign at every vertex of its region (the region is convex and the slack linear).
function judgeCheck(check: any, h: Rational, c: Rational) {
  const slack = (() => { const x = affine(check.available), y = affine(check.required); return {a: sub(x.a, y.a), b: sub(x.b, y.b), h: sub(x.h, y.h)}; })();
  const v = sub(h, c);
  if (cmp(slack.h, zero) === 0) return cmp(add(mul(slack.a, v), slack.b), zero) < 0 ? 'fail' : 'hold';
  const vertices = check.region?.vertices;
  if (!vertices?.length) return 'unknown';
  const values = vertices.map((p: any) => cmp(add(add(mul(slack.a, rational(p.width)), slack.b), mul(slack.h, rational(p.height))), zero));
  return values.every((s: number) => s >= 0) ? 'hold' : values.every((s: number) => s < 0) ? 'fail' : 'unknown';
}
function slackRoot(check: any) {
  const x = affine(check.available), y = affine(check.required), a = sub(x.a, y.a);
  return cmp(sub(x.h, y.h), zero) === 0 && cmp(a, zero) !== 0 ? div(sub(zero, sub(x.b, y.b)), a) : null;
}

const reasonOf = (row: any, choices?: { wide?: boolean }) => ({code: row.code, box: row.box ?? row.path ?? 'component', ...(row.path ? {path: row.path} : {}), ...(Number.isInteger(row.line) ? {line: row.line} : {}), ...(choices && Object.keys(choices).length ? {choices} : {})});
const reasonKey = (r: any) => JSON.stringify([r.code, r.box, r.path ?? null, r.choices ?? null]);

// The inherited values of one context, recorded in every report (inheritedContext); null where any is missing, varied
// across the viewport's widths, or differs from the others.
const agreed = (contexts: any) => {
  if (!contexts.length || contexts.some((x: any) => !x?.values)) return null;
  const first = JSON.stringify(canonicalValues(contexts[0].values));
  return contexts.every((x: any) => JSON.stringify(canonicalValues(x.values)) === first) ? canonicalValues(contexts[0].values) : null;
};
const agreedCustom = (customs: Record<string, {value: string | null | false}>[]) => Object.fromEntries([...new Set(customs.flatMap(x => Object.keys(x)))].sort()
  .map(name => [name, customs.every(x => Object.hasOwn(x, name) && x[name].value === customs[0][name]?.value) ? customs[0][name].value : false]));
const canonicalValues = (values: any) => Object.fromEntries(Object.keys(values).sort().map(k => [k, values[k]]));
// The inherited values that differ between what a summary assumed and what a place gives ([] where they agree).
// noListItems: the list style is not compared (only a list item's marker reads it).
const listStyle = new Set(['list-style-type', 'list-style-position']);
const inheritedDifferences = (assumed: Record<string, string> | null, given: any, {noListItems = false} = {}) => {
  if (!assumed) return ['the summary does not know the inherited values it was made under'];
  if (!given?.values) return [given?.varied ? 'the inherited values here differ across the viewport\'s widths' : 'the inherited values here are not known'];
  return [...new Set([...Object.keys(assumed), ...Object.keys(given.values)])].sort().filter(k => assumed[k] !== given.values[k] && !(noListItems && listStyle.has(k)))
    .map(k => `${k}: ${given.values[k] ?? '(not set)'} here, ${assumed[k] ?? '(not set)'} in the summary`);
};

// The custom properties a component takes from outside, from every report of it: a value that differs is not known.
function customReads(reports: any[]): Record<string, CustomRead> {
  const out: Record<string, CustomRead> = {};
  // (What it sets for a slot from a value of its place is read there by the children passed.)
  const forSlots = (report: any) => {
    const context = report?.inheritedContext ?? [], body = context.find((x: any) => x.tag === 'body')?.custom ?? {};
    return context.filter((x: any) => x.tag === 'veriss-slot').flatMap((x: any) => Object.values<any>(x.custom ?? {}).flatMap(c => c.reads)).map((name: string) => [name, {value: Object.hasOwn(body, name) ? body[name].value : null, layout: true}]);
  };
  for (const report of reports) for (const [name, read] of [...Object.entries<CustomRead>(report?.inheritedReads ?? {}), ...forSlots(report)] as [string, CustomRead][]) out[name] = Object.hasOwn(out, name)
    ? {value: out[name].value === read.value ? read.value : false, layout: out[name].layout || read.layout} : {...read};
  return Object.fromEntries(Object.keys(out).sort().map(name => [name, out[name]]));
}
// The value of a custom property at a placeholder: set between the body and it, or the body's; false where not known.
function customHere(report: LayoutSummary, path: string | null, name: string): string | null | false {
  const context = report.inheritedContext ?? [], here = context.find(x => x.path === path), body = context.find(x => x.tag === 'body');
  if (!here || !body) return false;
  const found = [here, body].find(x => x.custom && Object.hasOwn(x.custom, name));
  return found ? found.custom![name].value : null;
}
// The names a component reads (reads) whose value here is not the one it was checked with, as messages.
const customDifferences = (reads: Record<string, CustomRead> | undefined, here: (name: string) => string | null | false, layout: boolean) => Object.entries(reads ?? {})
  .filter(([name, read]) => read.layout === layout && (read.value === false || read.value !== here(name)))
  .map(([name, read]) => `${name}: ${customText(here(name))} here, ${customText(read.value)} in the summary`);
const customText = (value: string | null | false) => value === null ? '(not set)' : value === false ? '(not known)' : value;

const mostTargets = (list: PlacementFacts['targets'][]) => (['small', 'any', 'none'] as const).find(t => list.includes(t)) ?? 'none';
// The facts of several components, or states of one, together: the most any of them has.
function joinPlacement(list: (PlacementFacts | null | undefined)[]): PlacementFacts | null {
  const known = list.filter(Boolean) as PlacementFacts[];
  if (!known.length) return null;
  const most = (side: keyof PlacementFacts['outset']) => Math.max(...known.map(p => p.outset[side]));
  return {targets: mostTargets(known.map(p => p.targets)), outset: {top: most('top'), right: most('right'), bottom: most('bottom'), left: most('left')}, under: known.some(p => p.under)};
}
const reachesOut = (p: PlacementFacts | null | undefined) => Boolean(p && Object.values(p.outset).some(v => v > 0));
// The ids of every state's elements, with those its children render (report.childIds).
function idsOf(states: any[]): SummaryId[] {
  const out = new Map<string, number>(), seen = states.map(({report}) => {
    const always = new Map<string, boolean>();
    for (const e of report?.elements ?? []) if (e.id && !e.variant) always.set(e.id, true);
    for (const x of report?.childIds ?? []) always.set(x.id, always.get(x.id) || x.always);
    return always;
  });
  for (const always of seen) for (const [id, every] of always) out.set(id, (out.get(id) ?? 0) + (every ? 1 : 0));
  return [...out].sort(([a], [b]) => a < b ? -1 : 1).map(([id, n]) => ({id, always: n === states.length}));
}

export function inferSummary(analysis: SummaryInput, {component = 'Component', file = '', source, options, css, dependencies = [], blocks, intrinsic, markup}: InferSummaryOptions = {}): ComponentSummary {
  const input = normalize(analysis);
  const reports = input.states.map((s: { choices?: { wide?: boolean }; report: LayoutSummary }) => s.report).filter(Boolean);
  const assumptions = [...new Set([...input.assumptions, ...reports.flatMap((r: LayoutSummary) => r.assumptions ?? [])])];
  const viewport = reports[0]?.scope?.viewport ?? {minExact: String(input.host?.min ?? 0), maxExact: String(input.host?.max ?? 0), minInclusive: true, maxInclusive: true};
  // Whole-component Unknowns. broken: the viewport's widths do not map to host widths, so nothing found over them holds
  // for a host (every width Unknown, violations too); whole: an Unknown with no range (a violation still holds there).
  const broken: any[] = [], whole: { code: string; box: string }[] = [];
  // The host's width h is the width the root is placed in: its parent's content box (body), or the viewport less the
  // host inset where the root is the analysed tree's own. It must be v + c, the same c in every row of every state.
  let c = null;
  const display = new Set(), roots = new Map(), itemDiffers = new Set();
  const hostOf = (report: LayoutSummary, root: string) => {
    const parent = root.split('/').slice(0, -1).join('/'), rows = (report.sizes ?? []).filter((s) => s.path === parent);
    return rows.length ? rows.map((s) => affine(s.contentInlineSize)) : [{a: one, b: sub(zero, rational(String(report.scope?.hostInset ?? 0))), h: zero}];
  };
  for (const [i, {report}] of input.states.entries()) {
    if (!report) continue;
    const root = rootOf(report);
    if (root === undefined) { broken.push({code: 'U_SUMMARY_ROOT', box: 'component'}); continue; }
    if (root === null) continue; // a state that renders no element: nothing to place
    roots.set(i, root);
    for (const x of hostOf(report, root)) {
      if (cmp(x.a, one) !== 0 || cmp(x.h, zero) !== 0 || (c && cmp(c, x.b) !== 0)) { broken.push({code: 'U_SUMMARY_HOST', box: 'component'}); break; }
      c = x.b;
    }
    for (const row of report.sizes.filter((s: SizeRow) => s.path === root)) { if (row.display) display.add(row.display); for (const d of row.gridItemDiffers ?? []) itemDiffers.add(d); }
  }
  // No root in any state: an analysis that stopped before sizing it says why; otherwise nothing was placed.
  // (An accessibility Unknown does not say why: it is not the layout's.)
  if (!roots.size && !broken.length) broken.push(input.states.flatMap((st: { report: LayoutSummary }) => st.report?.diagnostics ?? []).find((d: Finding) => d.severity === 'unknown' && !a11yCode(d.code)) ?? {code: 'U_SUMMARY_ROOT', box: 'component'});
  c ??= zero;
  if (!(input.host && input.host.min !== undefined)) {
    // Without a host range the analysis is over the viewport: the viewport stands for the host only if the CSS ignores it.
    if (typeof css !== 'string' || viewportDependent(css)) broken.push({code: 'U_SUMMARY_VIEWPORT', box: 'component'});
    else assumptions.push('the host width stands for the viewport width: the CSS reads no viewport (no @media, viewport units or position: fixed)');
  }
  for (const u of input.unknowns) whole.push({code: u.code ?? 'U_ADAPTER', box: u.box ?? 'component'});
  if (cmp(c, zero) !== 0) assumptions.push(`the root is allocated the viewport width ${cmp(c, zero) < 0 ? '-' : '+'} ${exact(cmp(c, zero) < 0 ? sub(zero, c) : c)}px in the analysis`);

  // analyzed: the analysed viewport moved to host widths (a negative width is not one).
  let analyzed = shift(range(viewport), c);
  if (cmp(analyzed.min, zero) < 0) analyzed = {...analyzed, min: zero, minInclusive: true};
  if (cmp(analyzed.min, analyzed.max) > 0) analyzed = {...analyzed, max: analyzed.min};

  // Per state: the enforced checks of the root's subtree and the error and Unknown diagnostics, in host widths.
  const judged = input.states.map((state: { choices?: { wide?: boolean }; report: LayoutSummary }, i: number) => {
    const report = state.report, root = roots.get(i), choices = state.choices;
    if (!report) return {choices, checks: [], errors: [], unknowns: [{row: {code: 'U_SUMMARY_STATE', box: 'component'}}], status: 'unknown'};
    const suppressed = new Set((report.suppressed ?? []).map((d) => `${d.code}\u0000${d.path ?? d.box}`));
    const inRoot = (path: string) => root && (path === root || String(path).startsWith(`${root}/`));
    const checks = (report.checks ?? []).filter((k) => k.enforced && inRoot(k.path) && !suppressed.has(`${k.code}\u0000${k.path}`))
      .map((k) => ({row: k, range: shift(range(k.range), c)}));
    const diagnostics = (report.diagnostics ?? []).map((d: Finding) => ({row: d, range: d.range ? shift(range(d.range), c) : null}));
    return {choices, checks, errors: diagnostics.filter((d) => d.row.severity === 'error'), unknowns: diagnostics.filter((d) => d.row.severity === 'unknown'), status: report.status};
  });

  const bounds: Rational[] = [];
  for (const s of judged) {
    for (const k of s.checks) { bounds.push(k.range.min, k.range.max); const r = slackRoot(k.row); if (r) bounds.push(add(r, c)); }
    for (const d of [...s.errors, ...s.unknowns]) if (d.range) bounds.push(d.range.min, d.range.max);
  }
  // A verdict per cell between the ends: violated in some state, else Unknown in some state, else verified. The layout's
  // (host) leaves the accessibility findings out; the accessibility column reads them, one without a range at every
  // width. (A page is checked with its children's summaries, not their own checks: a finding left out here would reach
  // no report.)
  const kept = (d: { row: Finding; range: Range | null }, column: string) => column === 'accessibility' ? a11yCode(d.row.code) : !a11yCode(d.row.code);
  const verdictAt = (h: Rational, column = 'host') => {
    if (broken.length) return {status: 'unknown', reason: reasonOf(broken[0])};
    let unknown = null;
    for (const s of judged) {
      let failed = null, unsure = null;
      if (column === 'host') for (const k of s.checks) {
        if (!contains(k.range, h)) continue;
        const v = judgeCheck(k.row, h, c);
        if (v === 'fail') { failed = k.row; break; }
        if (v === 'unknown') unsure ??= k.row;
      }
      failed ??= s.errors.find((d: { row: Finding; range: Range }) => kept(d, column) && (d.range ? contains(d.range, h) : column === 'accessibility' || /^E_LAYOUT_/.test(d.row.code)))?.row;
      if (failed) return {status: 'violated', reason: reasonOf(failed, s.choices)};
      unsure ??= s.unknowns.find((d: { row: Finding; range: Range | null }) => kept(d, column) && (!d.range || contains(d.range, h)))?.row;
      // A state the analysis calls violated or Unknown that no row above explains: Unknown, never verified.
      if (column === 'host' && !unsure && s.status && s.status !== 'verified' && !s.errors.length && !s.unknowns.length) unsure = {code: 'U_SUMMARY_STATE', box: 'component'};
      if (unsure) unknown ??= reasonOf(unsure, s.choices);
    }
    if (whole.length) return {status: 'unknown', reason: unknown ?? reasonOf(whole[0])};
    return unknown ? {status: 'unknown', reason: unknown} : {status: 'verified'};
  };
  // With an analysis with block sizing (blocks), a width the analysis on the inline axis leaves Unknown takes its
  // verdict (an explicit height or a row track is Unknown without block sizing), unless the CSS may read the viewport's
  // height, which the analysis with block sizing covers only over the heights it was given.
  const sized: any = blocks && !input.states.some((st: any) => heightDependent(String(css ?? ''), String(st.html ?? ''))) ? inferSummary(blocks, {component, css}) : null;
  const sizedAt = (h: Rational, column = 'host') => {
    if (!sized) return null;
    // (In the accessibility column, its Unknown too: its reason says more than the stop on the inline axis.)
    for (const status of column === 'host' ? ['violated', 'verified'] : ['violated', 'verified', 'unknown']) { const p = sized[column][status].find((p: SerializedRange) => contains(range(p), h)); if (p) return {status, ...(p.reason ? {reason: p.reason} : {})}; }
    return null;
  };
  if (sized) for (const column of ['host', 'accessibility']) for (const p of [...sized[column].verified, ...sized[column].violated, ...sized[column].unknown]) bounds.push(rational(p.minExact), rational(p.maxExact));
  const columnOf = (column: string) => {
  const pieces: any[] = [];
  for (const cell of cells(analyzed, bounds)) {
    // (Where the layout is Unknown, the accessibility checks did not run on what it did not place: Unknown too.)
    const at = cmp(cell.min, cell.max) === 0 ? cell.min : midpoint(cell), own = verdictAt(at, column), layout = column === 'host' ? own : verdictAt(at),
      inline = own.status === 'verified' && layout.status === 'unknown' ? layout : own, verdict = inline.status === 'unknown' ? sizedAt(at, column) ?? inline : inline, last = pieces.at(-1);
    if (last && last.status === verdict.status && (verdict.status === 'verified' || reasonKey(last.reason) === reasonKey(verdict.reason))) Object.assign(last.range, {max: cell.max, maxInclusive: cell.maxInclusive});
    else pieces.push({...verdict, range: {...cell}});
  }
  const out: Record<string, any> = {analyzed: serializeRange(analyzed), verified: [], violated: [], unknown: []};
  for (const p of pieces) out[p.status].push(p.status === 'verified' ? serializeRange(p.range) : {...serializeRange(p.range), reason: p.reason});
  return {pieces, out};
  };
  const {pieces, out: host} = columnOf('host'), accessibility = columnOf('accessibility').out;

  // fills: the root's border box is the host's width wherever it is not violated.
  const outside = (r: Range) => pieces.every(p => p.status === 'violated' || !overlaps(p.range, r)), hostWidth = {a: one, b: c, h: zero};
  const fills = roots.size > 0 && !broken.length && [...roots].every(([i, root]) => input.states[i].report.sizes.filter((s: SizeRow) => s.path === root)
    .every((s: SizeRow) => same(affine(s.inlineSize!), hostWidth) || outside(shift(range(s.range), c))));
  // inherits: the inherited values the root takes from where it was analysed (the body), in every state; null where
  // they are not known or differ (then no parent's values are taken to match).
  // (Where the analysis on the inline axis placed no root, as it stops at an explicit height, the root is the one the
  // analysis with block sizing placed.)
  const placed = !roots.size && sized ? sized.root : null;
  const root = {display: placed ? placed.display : display.size === 1 ? [...display][0] : display.size ? [...display].sort().join(' | ') : 'none', fills: placed ? placed.fills : fills && display.size <= 1,
    inherits: agreed(input.states.map((st: { choices?: { wide?: boolean }; report: LayoutSummary }) => (st.report?.inheritedContext ?? []).find((x) => x.tag === 'body'))),
    // gridItem: what makes the root lay out otherwise as the only item of a grid cell than in block flow (empty: nothing);
    // null where no root was placed.
    gridItem: placed ? placed.gridItem ?? null : roots.size && !broken.length ? [...itemDiffers].sort() : null,
    // listItems: false where no box of the component is or may be a list item, in any state: no li or summary (list
    // items in the UA's style), no display: list-item in its CSS, and no child component or children passed (they may
    // hold one). Only a list item's marker reads list-style-type and list-style-position, so then the root's inheriting
    // others where it is put changes nothing. (True where a report or its elements are missing.)
    listItems: reports.length < input.states.length || reports.some((r: LayoutSummary) => !r.elements || r.elements.some((e) => e.tag === 'li' || e.tag === 'summary' || placeholderTags.has(e.tag)))
      || /list-item/i.test(`${input.analyzedCSS ?? ''}\n${css ?? ''}`),
    // custom: read from every analysis given: the one on the inline axis may stop before the boxes that read one.
    custom: customReads([...input.states, ...[blocks, intrinsic?.min, intrinsic?.max].flatMap(x => x ? normalize(x).states : [])].map((s: any) => s.report)),
    block: blocks ? blockSizes(normalize(blocks), css) : null,
    intrinsic: intrinsic ? {min: contentWidth(normalize(intrinsic.min)), max: contentWidth(normalize(intrinsic.max)), children: false} : null,
    // paint: what the text was measured against (ADR-0031 "accessibility"); from the analysis with block sizing where
    // the one on the inline axis stopped before painting.
    paint: paintOf(input, css) ?? sized?.root.paint ?? null};
  // slots: where the component renders its children (slotPlaceholder), its width as a function of the host's width on
  // each range, from every state. sizedByContent where the children's own size changes it (U_LAYOUT_SLOT_SIZE).
  const slots = new Map();
  for (const {report} of input.states) {
    if (!report) continue;
    for (const e of (report.elements ?? []).filter((e: any) => e.classes?.some((cl: string) => /^__slot\d+$/.test(cl)) && !e.variant)) {
      if (!slots.has(e.path)) slots.set(e.path, {name: e.classes.find((cl: string) => cl.startsWith('__slotname-'))?.slice('__slotname-'.length) ?? 'children', path: e.path, inline: new Map(), sizedByContent: false, contexts: [], paints: [], customs: []});
      const slot = slots.get(e.path);
      // item: 'grid' where the children are an item of a grid there (checkSlots admits only a grid whose cell does not
      // depend on its items); they take the cell of the box that stands for them.
      const parent = e.path.split('/').slice(0, -1).join('/');
      if ((report.sizes ?? []).some((row: SizeRow) => row.path === parent && row.display === 'grid')) slot.item = 'grid';
      slot.contexts.push((report.inheritedContext ?? []).find((x: any) => x.path === e.path));
      slot.customs.push(slot.contexts.at(-1)?.custom ?? {});
      slot.paints.push(paintAt(report, e.path));
      // (No width of the host is read where the analysis stopped short of the sizes: the slot's width is not known.)
      if (broken.length) { slot.sizedByContent = true; continue; }
      if ((report.diagnostics ?? []).some((d: Finding) => d.code === 'U_LAYOUT_SLOT_SIZE' && d.path === e.path || d.code === 'U_LAYOUT_SLOT_SIZE' && d.needs?.some((n: { path: string; box: string; contract: string }) => n.path === e.path))) slot.sizedByContent = true;
      for (const row of (report.sizes ?? []).filter((row: SizeRow) => row.path === e.path)) {
        const x = affine(row.allocatedInlineSize);
        if (cmp(x.h, zero) !== 0) { slot.sizedByContent = true; continue; }
        const piece = {...serializeRange(shift(range(row.range), c)), size: {coefficient: exact(x.a), constant: exact(sub(x.b, mul(x.a, c)))}};
        slot.inline.set(JSON.stringify(piece), piece);
      }
    }
  }
  const body = {host, accessibility, root, placement: joinPlacement([...input.states, ...blocks ? normalize(blocks).states : []].map((s: any) => s.report?.placement)), ids: idsOf(input.states), markup: markupOf(input, markup, input.analyzedCSS ?? css, input.reachCSS), slots: placed ? sized.slots : [...slots.values()].map(({contexts, paints, customs, ...slot}) => ({...slot, always: contexts.length === input.states.length, inline: [...slot.inline.values()], inherits: agreed(contexts), custom: agreedCustom(customs),
    paint: paints.every((p: any) => p && JSON.stringify(p) === JSON.stringify(paints[0])) ? paints[0] : null})), assumptions, dependencies: [...dependencies]};
  if (root.intrinsic) root.intrinsic.children = body.slots.length > 0;
  const fingerprint = sha256(canonical({version: 1, component, file, source: source ?? null, options: options ?? null, css: css ?? null, ...body}));
  return {version: 1, kind: 'summary', component, file, fingerprint, ...body} as any;
}

// ADR-0031, the child's own width: the width of the min-content (or max-content) grid column of an inline-grid body
// that holds the component's markup (veriss-adapter-core's intrinsic option), that is the widest margin box of its
// roots at that size, the same at every viewport width and in every state; or null where the analysis has an Unknown
// (U_A11Y_* aside) or the column has no single width.
function contentWidth(input: any) {
  let width = null;
  for (const state of input.states) {
    const report = state.report;
    if (!report || (report.diagnostics ?? []).some((d: any) => d.severity === 'unknown' && !/^U_A11Y_/.test(d.code))) return null;
    const rows = (report.sizes ?? []).filter((x: any) => /^body\b/.test(x.box) && x.path.split('/').length === 2);
    if (!rows.length) return null;
    for (const row of rows) {
      // (At a single viewport width, a row in terms of the viewport's width is one width too.)
      const x = affine(row.contentInlineSize), r = range(row.range), point = cmp(r.min, r.max) === 0;
      if ((!point && cmp(x.a, zero) !== 0) || cmp(x.h, zero) !== 0) return null;
      const value = add(mul(x.a, r.min), x.b);
      if (width && cmp(width, value) !== 0) return null;
      width = value;
    }
  }
  return width ? exact(width) : null;
}

// ADR-0031, the child's height: the root's border-box block size at each host width h, from an analysis with block
// sizing over a range of the viewport's heights. A piece is {range, size: a·h + b} or {range, reason} (Unknown): where
// the size follows the viewport's height (it has a height coefficient, or differs across the heights), the root has
// block margins or the page around it adds to its height (html is not as tall as the root), the analysis has an
// Unknown, the states differ, or the CSS may read a height (heightDependent).
// With slotHeights (the analysis gave the slot the viewport's height, 100vh: the height of the children passed, s),
// a height that follows it is the children's: a piece is {range, childrenHeight: s-range, size: a·h + b + k·s}, one
// for each range of s, and every s in the analysed heights has one.
function blockSizes(input: any, css: string | undefined) {
  const slotMode = Boolean(input.slotHeights);
  const unknownAll = (reason: Finding) => [{range: null, reason}];
  const pieces: any[] = [], bounds = [];
  let domain: any = null, H: Range | null = null;
  const heightReason = (box: string, path: string | null, message: string) => ({code: 'U_SUMMARY_HEIGHT', box, ...(path ? {path} : {}), message});
  for (const state of input.states) {
    const report = state.report, choices = state.choices;
    if (!report) { pieces.push(unknownAll({code: 'U_SUMMARY_STATE', box: 'component'})); continue; }
    const why = heightDependent(String(css ?? ''), String(state.html ?? ''));
    if (why) { pieces.push(unknownAll(heightReason('component', null, why))); continue; }
    const vp = report.scope?.viewport, heights = vp?.height;
    if (!heights) { pieces.push(unknownAll(heightReason('component', null, 'the analysis has no block sizing'))); continue; }
    H = range(heights);
    const root = rootOf(report);
    // (Several boxes at the top, as children passed render: their height is the body's, which holds them.)
    const body = (report.sizes ?? []).find((x: SizeRow) => /^body(?:@|$)/.test(x.box))?.path;
    const target = root === undefined ? body : root;
    const parent = target ? target.split('/').slice(0, -1).join('/') : null;
    const hostRows = target && target !== body ? (report.sizes ?? []).filter((x: SizeRow) => x.path === parent).map((x: SizeRow) => affine(x.contentInlineSize!)) : [];
    const c = hostRows[0] ? hostRows[0].b : sub(zero, rational(String(report.scope?.hostInset ?? 0)));
    if (hostRows.some((x: { a: Rational; b: Rational; h: Rational }) => cmp(x.a, one) !== 0 || cmp(x.h, zero) !== 0 || cmp(x.b, c) !== 0)) { pieces.push(unknownAll({code: 'U_SUMMARY_HOST', box: 'component'})); continue; }
    const analysed = shift(range(vp), c);
    domain = domain ? {...domain, min: cmp(analysed.min, domain.min) > 0 ? analysed.min : domain.min, max: cmp(analysed.max, domain.max) < 0 ? analysed.max : domain.max} : analysed;
    const items = [];
    for (const d of report.diagnostics ?? []) {
      if (d.severity !== 'unknown' || /^U_A11Y_/.test(d.code)) continue;
      const r = d.range ? shift(range(d.range), c) : null;
      if (r) bounds.push(r.min, r.max);
      items.push({range: r, reason: reasonOf(d, choices)});
    }
    if (target === undefined) { pieces.push(unknownAll({code: 'U_SUMMARY_ROOT', box: 'component'})); continue; }
    // (In slot mode, the state renders nothing at every height of the children analysed.)
    if (root === null) { items.push({range: null, srange: slotMode ? H : null, size: {a: zero, b: zero, k: zero}}); pieces.push(items); continue; }
    const page = (report.sizes ?? []).filter((x: SizeRow) => x.path === target.split('/')[0]);
    for (const row of (report.sizes ?? []).filter((x: SizeRow) => x.path === target)) {
      const r = shift(range(row.range), c);
      bounds.push(r.min, r.max);
      // (The layout's height, before a transform; where a margin collapses through the root, its height is not all it adds.)
      if (!row.blockSize || row.childMarginCollapsedThrough) { items.push({range: r, reason: heightReason(row.box, target, row.blockSize ? 'a margin collapses through the root' : 'the root\'s height is not known')}); continue; }
      const size = affine(row.blockSize);
      const rh = row.heightRange ? range(row.heightRange) : null, constraints = row.region?.constraints ?? [];
      const mixed = constraints.some((k: SerializedExpression) => cmp(rational(k.coefficient ?? '0'), zero) !== 0 && cmp(rational(k.heightCoefficient ?? '0'), zero) !== 0);
      const whole = rh && cmp(rh.min, H.min) === 0 && cmp(rh.max, H.max) === 0 && rh.minInclusive === H.minInclusive && rh.maxInclusive === H.maxInclusive
        && !constraints.some((k: SerializedExpression) => cmp(rational(k.heightCoefficient ?? '0'), zero) !== 0);
      if (!rh || mixed || (!slotMode && (cmp(size.h, zero) !== 0 || !whole))) {
        items.push({range: r, reason: heightReason(row.box, target, slotMode ? 'the root\'s height depends on the width and the children\'s height together' : 'the root\'s height follows the viewport\'s height')});
        continue;
      }
      const margins = page.some((p: SizeRow) => overlaps(shift(range(p.range), c), r) && (!p.heightRange || overlaps(range(p.heightRange), rh)) && (!p.blockSize || !same(affine(p.blockSize), size)));
      if (margins) { items.push({range: r, reason: heightReason(row.box, target, 'the root has a block margin, or the page around it adds to its height')}); continue; }
      items.push({range: r, srange: slotMode ? rh : null, size: {a: size.a, b: sub(size.b, mul(size.a, c)), k: size.h}});
    }
    pieces.push(items);
  }
  if (!domain) return [{...serializeRange({min: zero, max: zero, minInclusive: true, maxInclusive: true}), reason: pieces[0]?.[0]?.reason ?? heightReason('component', null, 'no state was sized')}];
  const sizeKey = (x: { a: Rational; b: Rational; k: Rational }) => `${exact(x.a)} ${exact(x.b)} ${exact(x.k)}`, rangeKey = (r: any) => r ? `${r.minInclusive ? '[' : '('}${exact(r.min)},${exact(r.max)}${r.maxInclusive ? ']' : ')'}` : '*';
  // At host width h: the sizes over the children's heights (one entry without slotHeights), or the reason none holds.
  const at = (h: Rational) => {
    let first = null;
    for (const items of pieces) {
      const here = items.filter((x: any) => !x.range || contains(x.range, h));
      const unknown = here.find((x: any) => x.reason);
      if (unknown) return {reason: unknown.reason};
      const entries = [...new Map(here.map((x: any) => [`${rangeKey(x.srange)} ${sizeKey(x.size)}`, x])).values()].sort((x: any, y: any) => x.srange && y.srange ? cmp(x.srange.min, y.srange.min) || (y.srange.minInclusive - x.srange.minInclusive) : 0);
      if (!entries.length) return {reason: heightReason('component', null, 'the root is not sized here')};
      if (!slotMode && entries.length > 1) return {reason: heightReason('component', null, 'the root\'s height differs between its cases')};
      if (slotMode) {
        // Every height of the children analysed, once.
        let reach: any = null;
        for (const x of entries) {
          const meets = reach === null ? cmp((x as any).srange.min, H!.min) === 0 && (x as any).srange.minInclusive === H!.minInclusive : cmp((x as any).srange.min, reach.max) === 0 && (x as any).srange.minInclusive !== reach.maxInclusive;
          if (!meets) return {reason: heightReason('component', null, 'the root\'s height is not decided for every height of the children')};
          reach = (x as any).srange;
        }
        if (cmp(reach.max, H!.max) !== 0 || reach.maxInclusive !== H!.maxInclusive) return {reason: heightReason('component', null, 'the root\'s height is not decided for every height of the children')};
      }
      const key = entries.map((x: any) => `${rangeKey(x.srange)} ${sizeKey(x.size)}`).join('|');
      if (first && first.key !== key) return {reason: heightReason('component', null, 'the root\'s height differs between its states')};
      first ??= {key, entries};
    }
    return {key: first!.key, entries: first!.entries};
  };
  const out: any[] = [];
  for (const cell of cells(domain, bounds)) {
    const v = at(cmp(cell.min, cell.max) === 0 ? cell.min : midpoint(cell)), last = out.at(-1);
    const alike = last && (v.key ? last.key === v.key : last.reason && reasonKey(last.reason) === reasonKey(v.reason) && last.reason.message === v.reason.message);
    if (alike) Object.assign(last.range, {max: cell.max, maxInclusive: cell.maxInclusive});
    else out.push({...v, range: {...cell}});
  }
  return out.flatMap(p => p.reason ? [{...serializeRange(p.range), reason: p.reason}] : p.entries.map((x: any) => ({...serializeRange(p.range),
    ...(slotMode ? {childrenHeight: serializeRange(x.srange)} : {}), size: {coefficient: exact(x.size.a), constant: exact(x.size.b), ...(slotMode ? {children: exact(x.size.k)} : {})}})));
}

/**
 * The child's min-content and max-content widths as the contract of its placeholder's text ({min, max}; max only with
 * min), or null: where the summary has none, or the parent passes children that change them (intrinsic.children).
 */
export function contentWidths(summary: ComponentSummary, {content}: { content?: ComponentSummary } = {}): { min: number; max?: number } | null {
  const w = summary?.root?.intrinsic;
  if (!w || w.min === null || (content && w.children)) return null;
  const min = decimal(rational(w.min)), max = w.max === null ? null : decimal(rational(w.max));
  return min === null ? null : {min, ...(max !== null && max >= min ? {max} : {})};
}

// A decimal the analysis can take back exactly (a box contract is in numbers), or null.
const decimal = (r: Rational) => { const text = exactDecimal(r); return text !== null && String(Number(text)) === text ? Number(text) : null; };
/**
 * The child's heights as the intrinsicBlockSize profile of its placeholder (its text is as wide as the host): one entry
 * per height, from h = 0. With a slot, the children passed (content: their summary, at the slot's width) give the
 * children's height; none passed, 0. Null where the summary has no heights, one is Unknown or not constant in h, the
 * children's height is not known, or a step falls on a width the profile cannot give exactly (a profile takes a new
 * height from its width on, inclusive).
 */
export function blockProfile(summary: ComponentSummary, {content}: { content?: ComponentSummary } = {}): { atLeastInlineSize: number; blockSize: number }[] | null {
  const block = summary?.root?.block;
  if (!Array.isArray(block) || !block.length) return null;
  const known = (p: any) => p.size && p.size.coefficient === '0';
  if (block.some(p => !known(p))) return null;
  let heights;
  if (!block.some((p: any) => p.childrenHeight)) heights = block.map((p: any) => ({r: range(p), height: rational(p.size.constant)}));
  else {
    const all = {min: rational(block[0].minExact), max: rational(block.at(-1)!.maxExact), minInclusive: block[0].minInclusive, maxInclusive: block.at(-1)!.maxInclusive};
    let passed;
    if (!content) passed = [{r: all, s: zero}];
    else {
      const slots = summary.slots ?? [], inner = content.root?.block;
      if (slots.length !== 1 || !Array.isArray(inner) || !inner.length || inner.some((q: any) => !known(q) || q.childrenHeight)) return null;
      passed = [];
      for (const piece of slots[0].inline) {
        const width = {a: rational(piece.size.coefficient), b: rational(piece.size.constant), h: zero};
        for (const q of inner) { const r = preimage(width, range(q), range(piece)); if (r) passed.push({r, s: rational((q as any).size.constant)}); }
      }
    }
    heights = [];
    for (const x of passed) for (const p of block) {
      if ((p as any).childrenHeight && !contains(range((p as any).childrenHeight), x.s)) continue;
      const r = intersect(range(p), x.r);
      if (r) heights.push({r, height: add(rational((p as any).size.constant), mul(rational((p as any).size.children ?? '0'), x.s))});
    }
  }
  heights.sort((x, y) => cmp(x.r.min, y.r.min) || ((y.r.minInclusive as any) - (x.r.minInclusive as any)));
  const profile = [];
  let last = null;
  for (const x of heights) {
    const meets = last === null ? cmp(x.r.min, zero) === 0 && x.r.minInclusive : cmp(x.r.min, last.r.max) === 0 && x.r.minInclusive !== last.r.maxInclusive;
    if (!meets) return null;
    if (!last || cmp(last.height, x.height) !== 0) {
      // (The profile takes the new height at its first width: the point must be the new piece's.)
      if (last && !x.r.minInclusive) return null;
      const from = decimal(x.r.min), size = decimal(x.height);
      if (from === null || size === null || size < 0) return null;
      profile.push({atLeastInlineSize: from, blockSize: size});
    }
    last = x;
  }
  // (A profile's last height holds at every width past it: the heights must reach the child's last width.)
  const end = block.at(-1);
  if (!last || cmp(last.r.max, rational(end!.maxExact)) !== 0 || last.r.maxInclusive !== end!.maxInclusive) return null;
  return profile.length ? profile : null;
}

const overlaps = (x: Range, y: Range) => {
  const lo = cmp(x.min, y.min) > 0 || (cmp(x.min, y.min) === 0 && !y.minInclusive) ? x : y;
  const hi = cmp(x.max, y.max) < 0 || (cmp(x.max, y.max) === 0 && !y.maxInclusive) ? x : y;
  const order = cmp(lo.min, hi.max);
  return order < 0 || (order === 0 && lo.minInclusive && hi.maxInclusive && contains(x, lo.min) && contains(y, lo.min));
};

// ADR-0031 stage 2: a parent checked against a child's summary.
//
// The child's tag is put in the parent's markup as a placeholder: a block box with text that has no size contract and
// an overflow: visible policy. Where the parent's layout asks for its content's size (an auto track, a flex item sized
// by its content, shrink-to-fit) or its height, the analysis is Unknown, as for any text with no size; where the parent
// gives it a width, nothing inside it is checked (the summary is). (Not an empty box: an empty box has a content size
// of 0, and the parent would be checked as if the child were that small.)
const childClass = (index: number) => `__child${index}`;
/** The placement facts of a child given children (contents): what the parent must judge at its placeholder. */
export const childPlacement = (summary: ComponentSummary, contents: readonly ComponentSummary[] = []): PlacementFacts | null => joinPlacement([summary.placement, ...contents.map(c => c.placement)]);
/**
 * The markup and box contract that stand for a child with a summary at its tag in the parent. With heights (a
 * blockProfile of the summary), the placeholder's text is that tall at each width: the parent's block axis is checked.
 * (Its width stays unknown: the parent's layout that asks for it is still Unknown.)
 */
export function childPlaceholder(name: string, index: number, line?: number, {heights, widths, placement}: { heights?: { atLeastInlineSize: number; blockSize: number }[] | null; widths?: { min: number; max?: number } | null; placement?: PlacementFacts | null } = {}): {
  html: string;
  boxes: Record<string, LayoutBoxContract>;
  /** The placeholder's path in the parent's report (null where no state renders it). */
  find(report: LayoutSummary): { path: string | null; line?: number | undefined };
} {
  const cls = childClass(index);
  return {
    html: `<veriss-child class="${cls}"${Number.isInteger(line) ? ` data-veriss-src-line="${line}"` : ''}>${String(name).replace(/[^\w.$-]/g, '')}</veriss-child>`,
    boxes: {[`.${cls}`]: {overflow: 'visible', ...(heights ? {intrinsicBlockSize: heights} : {}), ...(widths?.min !== undefined ? {minInlineSize: widths.min, ...(widths.max !== undefined ? {maxInlineSize: widths.max} : {})} : {}), ...(placement ? {placement} : {})}},
    find: report => ({path: (report.elements ?? []).find(e => e.classes?.includes(cls) && !e.variant)?.path ?? null, name, ...(Number.isInteger(line) ? {line} : {})}),
  };
}

const unbounded = {min: null, max: null, minInclusive: false, maxInclusive: false};
// {v in within : a(v) in set}: an interval, as a(v) is affine; set may be unbounded on a side (min or max null).
function preimage(a: { a: Rational; b: Rational; h: Rational }, set: any, within: Range) {
  if (cmp(a.a, zero) === 0) {
    const v = a.b, inside = (set.min === null || cmp(v, set.min) > 0 || (cmp(v, set.min) === 0 && set.minInclusive)) && (set.max === null || cmp(v, set.max) < 0 || (cmp(v, set.max) === 0 && set.maxInclusive));
    return inside ? within : null;
  }
  const at = (x: Rational | null) => x === null ? null : div(sub(x, a.b), a.a), up = cmp(a.a, zero) > 0;
  const lo = up ? {x: at(set.min), inclusive: set.minInclusive} : {x: at(set.max), inclusive: set.maxInclusive};
  const hi = up ? {x: at(set.max), inclusive: set.maxInclusive} : {x: at(set.min), inclusive: set.minInclusive};
  return intersect(within, {min: lo.x ?? within.min, minInclusive: lo.x === null ? within.minInclusive : lo.inclusive, max: hi.x ?? within.max, maxInclusive: hi.x === null ? within.maxInclusive : hi.inclusive});
}
// Adjacent or overlapping intervals of one finding as one.
function merged(list: any) {
  const out: Range[] = [];
  for (const r of [...list].sort((x, y) => cmp(x.min, y.min) || (y.minInclusive - x.minInclusive))) {
    const last = out.at(-1);
    const meets = last && (cmp(r.min, last.max) < 0 || (cmp(r.min, last.max) === 0 && (r.minInclusive || last.maxInclusive)));
    if (!meets) { out.push({...r}); continue; }
    const order = cmp(r.max, last.max);
    if (order > 0 || (order === 0 && r.maxInclusive)) Object.assign(last, {max: r.max, maxInclusive: r.maxInclusive});
  }
  return out;
}
const witnessOf = (r: Range) => integerIn(r) ?? (cmp(r.min, r.max) === 0 ? r.min : midpoint(r));
const decimalText = (x: Rational) => String(Number(x.n) / Number(x.d));

// Where a width w(v) (affine on each row's viewport range) lands in a summary's host ranges: the violated and Unknown
// ranges, and the widths outside what the summary analysed. Returns, per range of the summary, the viewport ranges
// that reach it and the width on each.
// (column: the summary's host verdicts, or its accessibility column, whose widths outside the analysed ones the host's
// verdicts already report.)
function judge(rows: { r: Range; a: { a: Rational; b: Rational; h: Rational }; fills?: boolean }[], summary: any, column = 'host') {
  const analyzed = range(summary.host.analyzed), verdicts = summary[column];
  if (!verdicts) return [];
  const pieces = [
    ...verdicts.violated.map((r: any) => ({severity: 'error', set: range(r), reason: r.reason, host: r})),
    ...verdicts.unknown.map((r: any) => ({severity: 'unknown', set: range(r), reason: r.reason, host: r})),
    ...(column === 'host' ? [
      {severity: 'unknown', set: {...unbounded, max: analyzed.min, maxInclusive: !analyzed.minInclusive}, reason: null},
      {severity: 'unknown', set: {...unbounded, min: analyzed.max, minInclusive: !analyzed.maxInclusive}, reason: null},
    ] : []),
  ];
  const found = new Map<string, any>();
  for (const {r, a} of rows) for (const piece of pieces) {
    const hit = preimage(a, piece.set, r);
    if (!hit) continue;
    const key = JSON.stringify([piece.severity, piece.reason, piece.host?.minExact ?? null]);
    if (!found.has(key)) found.set(key, {...piece, parts: []});
    found.get(key).parts.push({r: hit, a});
  }
  return [...found.values()].flatMap(f => merged(f.parts.map((part: { r: Range; a: { a: Rational; b: Rational; h: Rational } }) => part.r)).map(r => {
    const w = witnessOf(r), a = f.parts.find((part: { r: Range; a: { a: Rational; b: Rational; h: Rational } }) => contains(part.r, w)).a, given = add(mul(a.a, w), a.b);
    const host = f.host ? {min: f.host.min, max: f.host.max, minInclusive: f.host.minInclusive, maxInclusive: f.host.maxInclusive, minExact: f.host.minExact, maxExact: f.host.maxExact}
      : serializeRange(f.set.min === null ? {...f.set, min: given} : {...f.set, max: given});
    return {severity: f.severity, reason: f.reason, host, range: serializeRange(r), witness: {viewport: Number(decimalText(w)), viewportExact: exact(w), allocated: Number(decimalText(given)), allocatedExact: exact(given)}, given};
  }));
}
// An accessibility Unknown whose reason is the layout's, over host widths where the host verdict is Unknown: the host's
// finding already says so.
const mirrorsHost = (f: any, s: ComponentSummary) => f.severity === 'unknown' && !a11yCode(f.reason?.code) && merged(s.host.unknown.map(range)).some(m => {
  const x = range(f.host);
  return (cmp(m.min, x.min) < 0 || (cmp(m.min, x.min) === 0 && (m.minInclusive || !x.minInclusive))) && (cmp(m.max, x.max) > 0 || (cmp(m.max, x.max) === 0 && (m.maxInclusive || !x.maxInclusive)));
});
const identity = (s: ComponentSummary) => ({component: s.component, file: s.file, fingerprint: s.fingerprint});
// A child's accessibility violation as the parent reports it: its own where the parent cannot undo it: a contrast, where
// the paint its summary assumed holds here (paintHolds), and a target too small, which the parent's targets can only
// crowd further. Any other may depend on where the child is (a list item outside a list, a label or an id elsewhere):
// U_A11Y_CHILD (Unknown).
const holdsAnywhere = (code: any, paintHolds: boolean) => code === 'E_A11Y_TARGET_SIZE' || (paintHolds && /CONTRAST$/.test(code));
// (restyled: a rule here may style the child's elements otherwise than where its summary was made: no violation holds.)
const placedFinding = (f: any, paintHolds: boolean, restyled = false) => f.severity === 'error' && (restyled || !holdsAnywhere(f.reason.code, paintHolds)) ? {code: 'U_A11Y_CHILD', severity: 'unknown', contextual: true} : {code: f.reason.code, severity: f.severity, contextual: false};
const where = (s: ComponentSummary, reason: any) => `${reason.code} on ${reason.box}${s.file ? ` in ${s.file}${reason.line ? `:${reason.line}` : ''}` : ''}`;
// The viewport ranges and allocations a(v) of a placed box, or the reason none can be read on a row.
const allocations = (report: LayoutSummary, path: string | null) => (report.sizes ?? []).filter((x: any) => x.path === path).map((row) => ({r: range(row.range), a: affine(row.allocatedInlineSize), fills: same(affine(row.allocatedInlineSize), affine(row.inlineSize))}));
const compose = (outer: { a: Rational; b: Rational; h: Rational; }, inner: { a: Rational; b: Rational; h: Rational }) => ({a: mul(outer.a, inner.a), b: add(mul(outer.a, inner.b), outer.b), h: zero});

/**
 * The parent's report with each placed child checked against its summary: the width the parent gives the child's tag,
 * a(v), over every viewport range, in the child's host ranges. Findings inside a placeholder are dropped; an Unknown it
 * causes (the parent asks for its own size or its height) is U_LAYOUT_CHILD_SIZE. A child given children (content: the
 * summary of the markup the parent passes) has them checked at the width of its slot, slot(a(v)), in the parent.
 */
export function checkChildren<R extends LayoutSummary>(report: R, children: readonly ChildPlacement[]): R & { dependencies: SummaryDependency[] } {
  const placed = children.filter(c => c.path);
  const within = (path: string | undefined) => placed.find(c => path && (path === c.path || String(path).startsWith(`${c.path}/`)));
  const childOf = (d: LayoutDiagnostic) => within(d.path) ?? placed.find(c => d.needs?.some(n => n.path === c.path));
  const diagnostics = [], inheritedReads: Record<string, CustomRead> = {...report.inheritedReads};
  // What a child reads where it is put, this component reads from its own place, but for what it sets itself.
  const readsThrough = (path: string | null, name: string, layout: boolean) => {
    const context = report.inheritedContext ?? [], own = context.find(x => x.path === path)?.custom, body = context.find(x => x.tag === 'body')?.custom;
    for (const from of own && Object.hasOwn(own, name) ? own[name].reads : [name]) inheritedReads[from] = {value: body && Object.hasOwn(body, from) ? body[from].value : null, layout: layout || Boolean(inheritedReads[from]?.layout)};
  };
  for (const d of report.diagnostics ?? []) {
    const c = childOf(d);
    if (!c) { diagnostics.push(d); continue; }
    // An accessibility finding on the box that stands for the child is about the placeholder's text, not the child's
    // markup. Its colours are the child's own check's. Anything else (the parent covers, clips or scrolls the tag) may
    // hide the child's text or controls, which the placeholder does not have: Unknown.
    if (a11yCode(d.code) && within(d.path)) {
      // (What the engine finds of the child's placement contract is about the child: childPlacement.)
      if ((d as any).rule === 'child-placement') { diagnostics.push({...d, box: `<${c.name}>`, child: c.name, ...(Number.isInteger(c.line) ? {line: c.line} : {}), message: `<${c.name}>${d.message.slice(d.message.indexOf(': '))}`}); continue; }
      if (placeholderOnly(d) || (d.severity !== 'unknown' && d.severity !== 'error')) continue;
      diagnostics.push({code: 'U_A11Y_CHILD', severity: 'unknown', box: `<${c.name}>`, path: c.path, child: c.name, ...(d.range ? {range: d.range} : {}), ...(Number.isInteger(c.line) ? {line: c.line} : {}),
        via: [{code: d.code, box: d.box, ...(d.path ? {path: d.path} : {})}],
        message: `<${c.name}>: the parent's layout affects the accessibility of the child's tag here (${d.code}: ${d.message}), and the tag does not have the child's text or controls`});
      continue;
    }
    if (d.severity !== 'unknown') continue;
    const height = /height/i.test(d.message);
    diagnostics.push({...d, code: 'U_LAYOUT_CHILD_SIZE', child: c.name, ...(height ? {axis: 'block'} : {}), ...(Number.isInteger(c.line) ? {line: c.line} : {}),
      message: `<${c.name}>: the parent's layout here depends on the child's ${height ? 'height' : 'own width (min- or max-content)'}, which its summary does not give (${d.message})`});
  }
  // The ids each child (and the markup passed to it) renders, against each other's and this component's own.
  const contentsOf = (c: ChildPlacement) => Object.values(c.contents ?? (c.content ? {children: c.content} : {}));
  // (What is passed to a slot is there once for each place the child renders it, and for certain only where every state
  // of the child does.)
  const childIds = placed.flatMap(c => [...(c.summary.ids ?? []), ...Object.entries(c.contents ?? (c.content ? {children: c.content} : {})).flatMap(([name, content]) =>
    (c.summary.slots ?? []).filter(slot => slot.name === name).flatMap(slot => (content.ids ?? []).map(x => ({...x, always: x.always && slot.always === true}))))].map(x => ({...x, c})));
  if (report.accessibility) {
    const own = new Set((report.elements ?? []).filter(e => e.id && !e.variant).map(e => e.id));
    for (const id of new Set(childIds.map(x => x.id))) {
      const holders = childIds.filter(x => x.id === id), {c} = holders.at(-1)!, count = holders.length + (own.has(id) ? 1 : 0);
      if (count < 2) continue;
      const always = holders.filter(x => x.always).length + (own.has(id) ? 1 : 0) > 1;
      diagnostics.push({code: always ? 'E_A11Y_DUPLICATE_ID' : 'U_A11Y_CHILD', severity: always ? 'error' : 'unknown', rule: 'duplicate-id', id, box: `<${c.name}>`, path: c.path, child: c.name, ...(Number.isInteger(c.line) ? {line: c.line} : {}),
        message: `<${c.name}>: id ${JSON.stringify(id)} is used by ${count} elements here${always ? '' : ', where the states of the children that render it hold together'}`});
    }
  }
  for (const c of placed) {
    // What is passed to a slot lies inside the child, whose own targets and boxes are around it: where is not known.
    const inner = joinPlacement(contentsOf(c).map(x => x.placement)), outer = c.summary.placement;
    if (report.accessibility && inner && outer) {
      const why = mostTargets([inner.targets, outer.targets]) === 'small' && inner.targets !== 'none' && outer.targets !== 'none' ? 'a target of the child or of what is passed to it passes only by the space around it, and the other has a target too'
        : reachesOut(inner) ? 'a box of what is passed to it paints or takes the pointer outside the slot' : null;
      if (why) diagnostics.push({code: 'U_A11Y_CHILD', severity: 'unknown', box: `<${c.name}>`, path: c.path, child: c.name, ...(Number.isInteger(c.line) ? {line: c.line} : {}), message: `<${c.name}>: ${why}`});
    }
    const s = c.summary, base = {box: `<${c.name}>`, path: c.path, child: c.name, ...(Number.isInteger(c.line) ? {line: c.line} : {})};
    const rows = allocations(report, c.path), usable = [];
    // (A summary Unknown at every width it analysed is Unknown at whatever width the child gets: its own reason is the
    // one to report, even where its root's size or inherited values were never read.)
    const unknownEverywhere = !s.host.verified.length && !s.host.violated.length && s.host.unknown.length > 0;
    const inheritedHere = (report.inheritedContext ?? []).find(x => x.path === c.path), customAt = (name: string) => customHere(report, c.path, name),
      differs = unknownEverywhere ? [] : [...inheritedDifferences(s.root.inherits, inheritedHere, {noListItems: s.root.listItems === false}), ...customDifferences(s.root.custom, customAt, true),
        ...(s.root.custom ? [] : ['the summary does not say which custom properties it reads (it was made by an earlier version)'])];
    for (const [name, read] of Object.entries(s.root.custom ?? {})) readsThrough(c.path, name, read.layout);
    for (const [slotName, content] of Object.entries(c.contents ?? (c.content ? {children: c.content} : {}))) for (const [name, read] of Object.entries(content.root?.custom ?? {}))
      if (!Object.hasOwn(s.slots?.find(x => x.name === slotName)?.custom ?? {}, name)) readsThrough(c.path, name, read.layout);
    if (differs.length) { diagnostics.push({code: 'U_LAYOUT_CHILD_SIZE', severity: 'unknown', ...base, inherited: differs, message: `<${c.name}>: its root inherits other values here than its summary was made under (${differs.join('; ')}), so its summary does not hold here`}); continue; }
    const styled = movingRules(report, c.path);
    if (styled.length) { diagnostics.push({code: 'U_LAYOUT_CHILD_SIZE', severity: 'unknown', ...base, message: `<${c.name}>: a rule styles the box that stands for the child, which is not in the DOM (${styled.map(ruleText).join('; ')}): the child's root may not be styled so, and the width it gets is not known`}); continue; }
    // (ADR-0031 stage 5) A rule of the parent's that may style the child's elements otherwise than where its summary
    // was made: Unknown wherever the child is.
    if (c.reach?.length) diagnostics.push({code: 'U_SUMMARY_SCOPE', severity: 'unknown', ...base, selectors: c.reach,
      message: `<${c.name}>: a rule here may style the child's elements otherwise than where its summary was made (${c.reach.slice(0, 3).join(', ')}${c.reach.length > 3 ? ', …' : ''}), so its summary may not hold here`});
    if (c.contentReach?.length) diagnostics.push({code: 'U_SUMMARY_SCOPE', severity: 'unknown', box: `<${c.name}> children`, child: c.name, ...(Number.isInteger(c.line) ? {line: c.line} : {}), selectors: c.contentReach,
      message: `the children passed to <${c.name}>: a rule may style them through the child's markup, or the child's own (${c.contentReach.slice(0, 3).join(', ')}${c.contentReach.length > 3 ? ', …' : ''}), which was not applied where they were analysed`});
    const unusable = (code: string, why: string) => (r: Range) => diagnostics.push({code, severity: 'unknown', ...base, range: serializeRange(r), message: `<${c.name}>: ${why}, so its summary is not checked here`});
    // The child's contrast was measured against what lay behind its root where its summary was made: elsewhere it is
    // Unknown (with the accessibility checks on).
    const paintHere = report.accessibility ? paintAt(report, c.path) : null, paintDiffers = report.accessibility ? [paintDifference(s.root.paint, paintHere), ...customDifferences(s.root.custom, customAt, false)].filter(Boolean).join('; ') : null;
    if (paintDiffers) diagnostics.push({code: 'U_A11Y_CHILD', severity: 'unknown', ...base, via: [{...identity(s), code: 'U_A11Y_CHILD', box: 'component'}],
      message: `<${c.name}>: its text's contrast was judged where its summary was made, and does not hold here: ${paintDiffers}`});
    // With its heights (c.heights, the placeholder's profile): the summary's height is the root's own (auto) height. A
    // parent that gives the tag another one (a stretched grid or flex item, a fixed height) lays the child out at a
    // height its summary was not made for: Unknown there, on the block axis.
    if (Array.isArray(c.heights)) for (const row of (report.sizes ?? []).filter(x => x.path === c.path)) {
      const within = range(row.range);
      if (!row.contentBlockSize) { diagnostics.push({code: 'U_LAYOUT_CHILD_SIZE', severity: 'unknown', ...base, axis: 'block', range: serializeRange(within), message: `<${c.name}>: the height the parent gives the child's tag is not known here, so its summary's height is not checked against it`}); continue; }
      const width = affine(row.contentInlineSize), height = affine(row.contentBlockSize);
      c.heights.forEach((step, i) => {
        const next = c.heights![i + 1], set = {min: q(String(step.atLeastInlineSize)), minInclusive: true, max: next ? q(String(next.atLeastInlineSize)) : null, maxInclusive: false};
        const at = preimage(width, set, within);
        if (at && !(cmp(height.a, zero) === 0 && cmp(height.h, zero) === 0 && cmp(height.b, q(String(step.blockSize))) === 0))
          diagnostics.push({code: 'U_LAYOUT_CHILD_SIZE', severity: 'unknown', ...base, axis: 'block', range: serializeRange(at),
            message: `<${c.name}>: the parent gives the child's tag a height other than its own (${step.blockSize}px at that width; a stretched item or a fixed height), which its summary was not made for`});
      });
    }
    for (const row of rows) {
      if (unknownEverywhere) usable.push(row);
      else if (!s.root.fills || !row.fills) unusable('U_LAYOUT_CHILD_SIZE', s.root.fills ? 'the parent sizes the child\'s tag itself (a width, a margin)' : `its root does not fill the width it is given (display: ${s.root.display})`)(row.r);
      else if (cmp(row.a.h, zero) !== 0) unusable('U_LAYOUT_CHILD_HOST', 'the width the parent gives depends on the viewport height')(row.r);
      else usable.push(row);
    }
    // (Where a rule may style the child's elements otherwise, an overflow its summary found may not happen: Unknown.)
    const restyled = Boolean(c.reach?.length);
    for (const judged of judge(usable, s)) {
      const f: any = restyled && judged.severity === 'error' ? {...judged, severity: 'unknown', restyled: true} : judged;
      const what = f.restyled ? `overflows at that width where its summary was made (${where(s, f.reason)}), which a rule here may change` : f.severity === 'error' ? `overflows at that width (${where(s, f.reason)})` : f.reason ? `is Unknown at that width (${f.reason.code})` : `was not analysed at that width (its summary covers ${s.host.analyzed.minExact}px to ${s.host.analyzed.maxExact}px)`;
      diagnostics.push({code: f.severity === 'error' ? 'E_LAYOUT_CHILD_HOST' : 'U_LAYOUT_CHILD_HOST', severity: f.severity, ...base, range: f.range, witness: f.witness,
        via: [{...identity(s), ...(f.reason ?? {code: 'U_SUMMARY_ANALYZED', box: 'host'}), host: f.host}],
        message: `<${c.name}> is given ${f.witness.allocated}px at viewport ${f.witness.viewport}px, and it ${what}`});
    }
    // The accessibility findings that change with the width (the summary's accessibility column), at the width the
    // parent gives: on the child's tag, with the child's reason.
    for (const f of judge(usable, s, 'accessibility')) {
      if (mirrorsHost(f, s)) continue;
      const {code, severity, contextual} = placedFinding(f, !paintDiffers, restyled);
      diagnostics.push({code, severity, ...base, range: f.range, witness: f.witness, via: [{...identity(s), ...f.reason, host: f.host}],
        message: `<${c.name}> is given ${f.witness.allocated}px at viewport ${f.witness.viewport}px, and its accessibility check ${contextual ? 'fails where it was checked on its own, which may not hold where it is placed' : f.severity === 'error' ? 'fails' : 'is Unknown'} at that width (${where(s, f.reason)})`});
    }
    // contents: the markup passed to each slot by its name ('children': the default one; c.content stands for it).
    const contents = c.contents ?? (c.content ? {children: c.content} : null);
    if (!contents || !Object.keys(contents).length) continue;
    // (A summary with no slot was made without the children rendered: where they go is not known. The same for markup
    // passed to a name the child has no slot of.)
    if (!s.slots?.length) { for (const row of usable) unusable('U_LAYOUT_SLOT_SIZE', 'its summary has no slot for the children passed (it was made without them)')(row.r); continue; }
    const missing = Object.keys(contents).filter(name => !s.slots.some(slot => slot.name === name));
    if (missing.length) for (const row of usable) unusable('U_LAYOUT_SLOT_SIZE', `its summary has no slot named ${missing.join(', ')} for what is passed there`)(row.r);
    // The markup the parent passes, in each slot of the child of its name: at slot(a(v)) wide.
    for (const slot of s.slots ?? []) {
      const content = contents[slot.name];
      if (!content) continue;
      const customInSlot = (name: string) => slot.custom && Object.hasOwn(slot.custom, name) ? slot.custom[name] : customAt(name);
      const passedUnder = [...inheritedDifferences(content.root?.inherits, slot.inherits ? {values: slot.inherits} : null), ...customDifferences(content.root?.custom, customInSlot, true)];
      if (passedUnder.length) { for (const row of usable) unusable('U_LAYOUT_SLOT_SIZE', `the children passed were analysed under other inherited values than its ${slot.name} gives (${passedUnder.join('; ')})`)(row.r); continue; }
      if (slot.sizedByContent) { for (const row of usable) unusable('U_LAYOUT_SLOT_SIZE', `the width of its ${slot.name} depends on what is passed`)(row.r); continue; }
      // In a grid the children passed are an item of the cell, analysed in block flow: only a root that lays out as one
      // as it did there is as wide as the cell.
      if (slot.item === 'grid' && !(Array.isArray(content.root?.gridItem) && !content.root.gridItem.length)) {
        const why = content.root?.gridItem?.length ? `their root is an item of a grid there, and lays out otherwise as one than where it was analysed (${content.root.gridItem.join('; ')})` : 'they are an item of a grid there, and how their root lays out as one is not known';
        for (const row of usable) unusable('U_LAYOUT_SLOT_SIZE', `the ${slot.name} passed: ${why}`)(row.r);
        continue;
      }
      // The children's contrast against what lies behind the slot: known where the child's own paint holds here as its
      // summary assumed it, or the child paints an opaque background behind the slot itself.
      let contentPaintHolds = true;
      if (report.accessibility && s.root.paint !== undefined) {
        const known = !paintDiffers && s.root.paint && (!s.root.paint.independent || slot.paint?.backdrop.opaque) ? slot.paint : null;
        const why = known ? [paintDifference(content.root?.paint, known), ...customDifferences(content.root?.custom, customInSlot, false)].filter(Boolean).join('; ') : 'what lies behind its children here is not known';
        contentPaintHolds = !why;
        if (why) diagnostics.push({code: 'U_A11Y_CHILD', severity: 'unknown', box: `<${c.name}> ${slot.name}`, child: c.name, ...(Number.isInteger(c.line) ? {line: c.line} : {}), via: [{...identity(s), code: 'U_A11Y_CHILD', box: slot.name}],
          message: `the ${slot.name} passed to <${c.name}>: their text's contrast was judged on its own, and does not hold there: ${why}`});
      }
      const widths = usable.flatMap(row => slot.inline.flatMap(piece => {
        const hit = preimage(row.a, range(piece), row.r);
        return hit ? [{r: hit, a: compose(affine(piece.size), row.a)}] : [];
      }));
      const slotAt = {...identity(s), name: slot.name, path: slot.path};
      const contentRestyled = Boolean(c.contentReach?.length);
      for (const f of [...judge(widths, content).map(f => contentRestyled && f.severity === 'error' ? {...f, placed: {code: 'U_LAYOUT_CHILD_HOST', severity: 'unknown', contextual: true}} : f), ...judge(widths, content, 'accessibility').filter(f => !mirrorsHost(f, content)).map(f => ({...f, placed: placedFinding(f, contentPaintHolds, contentRestyled)}))]) {
        const reason = f.reason ?? {code: 'U_LAYOUT_CHILD_HOST', box: `<${c.name}> ${slot.name}`};
        diagnostics.push({code: (f as any).placed?.code ?? reason.code, severity: (f as any).placed?.severity ?? f.severity, box: reason.box, child: c.name, ...(Number.isInteger(reason.line) ? {line: reason.line} : Number.isInteger(c.line) ? {line: c.line} : {}),
          range: f.range, witness: f.witness, via: [{...reason, host: f.host, slot: slotAt}],
          message: `the ${slot.name} passed to <${c.name}> get ${f.witness.allocated}px at viewport ${f.witness.viewport}px, and ${(f as any).placed?.contextual ? `fail where they were analysed (${where(content, reason)}), which may not hold there` : f.severity === 'error' ? `overflow there (${where(content, reason)})` : f.reason ? `are Unknown there (${reason.code})` : 'were not analysed at that width'}`});
      }
    }
  }
  const dependencies = [...new Map(placed.map(c => [c.summary.fingerprint, identity(c.summary)])).values()];
  return withDiagnostics(report, diagnostics, (row: any) => !within(row.path), {dependencies, ...(childIds.length ? {childIds: childIds.map(({id, always}) => ({id, always}))} : {}), ...(Object.keys(inheritedReads).length ? {inheritedReads} : {})});
}
/**
 * The reading of a state without block sizing (its inline axis), joined with the block-axis Unknowns (axis: 'block')
 * where the reading with heights stopped on a child's or the children's height: the widths are judged, the block axis
 * is not.
 */
export function withBlockAxisUnknown<R extends LayoutSummary>(inline: R, stopped: readonly LayoutDiagnostic[]): R & { blockAxis: { status: 'unknown'; diagnostics: number } } {
  return withDiagnostics(inline, [...inline.diagnostics, ...stopped], () => true, {blockAxis: {status: 'unknown', diagnostics: stopped.length}});
}
function withDiagnostics(report: any, diagnostics: any, keep: any, extra = {}) {
  const out = {...report, diagnostics, status: reportStatus(diagnostics), ...extra};
  out.ok = out.status === 'verified';
  if (report.layoutWarnings) out.layoutWarnings = report.layoutWarnings.filter(keep);
  if (report.accessibility) out.accessibility = {...report.accessibility, warnings: report.accessibility.warnings.filter(keep), exempted: report.accessibility.exempted.filter(keep)};
  if (report.integrity) out.integrity = {...report.integrity, warnings: report.integrity.warnings.filter(keep), exempted: report.integrity.exempted.filter(keep)};
  return out;
}

// ADR-0031 stage 3: where a component renders its children. The slot is a box like a child's placeholder (text with no
// size): a layout that sizes it by its content is Unknown (U_LAYOUT_SLOT_SIZE); one that gives it a width says what
// the children must fit (OBLIGATION). The children are laid out as the block's content, so a slot in a flex or grid
// container (where each child would be an item of its own) or one that does not fill its block is U_LAYOUT_SLOT_SIZE.
// An author rule that reaches a placeholder box (veriss-child, veriss-slot: not in the DOM) styles what the analysis put
// in, not the child's root or the children. A declaration is taken to leave the box where it is only when it paints
// (colours, backgrounds, shadows, decorations, the cursor, custom properties) or sets a margin, padding or border width
// to 0 or a border style to none, which the box has before any rule, or box-sizing, which changes nothing on a box with
// no width, padding or border. Any other (a display, a size, a non-zero margin, a font, a direction, content on a
// pseudo-element) may change the box: the box is Unknown.
const zeroable = /^(?:margin|padding)(?:-(?:top|right|bottom|left|block-start|block-end|inline-start|inline-end))?$|^border-(?:top|right|bottom|left|block-start|block-end|inline-start|inline-end)-width$/;
/** Whether a declaration of a rule that reaches a placeholder box may change where it is (ADR 0031): conservative. */
export function movesPlaceholder({property, value}: { property: string; value?: string | undefined }): boolean {
  const v = String(value ?? '').trim().toLowerCase();
  if (paintsOnly(property) || property === 'box-sizing') return false;
  if (zeroable.test(property) && /^0(?:\.0+)?(?:px|em|rem|%)?$/.test(v)) return false;
  if (/^border-(?:top|right|bottom|left|block-start|block-end|inline-start|inline-end)-style$/.test(property) && v === 'none') return false;
  return true;
}
// The rules of a report that reach the placeholder at path with a declaration that may move it.
const movingRules = (report: LayoutSummary, path: string | null) => (report.placeholderRules ?? []).filter((r) => r.path === path && r.declarations.some(movesPlaceholder));
const ruleText = (r: any) => `${r.selector}${r.file ? ` (${r.file}${r.line ? `:${r.line}` : ''})` : ''} sets ${r.declarations.filter(movesPlaceholder).map((d: { property: string; value?: string }) => `${d.property}: ${d.value}`).join(', ')}`;

const slotClass = (index: number) => `__slot${index}`;
/** The markup and box contract that stand for the children a component renders ({children}). */
export function slotPlaceholder(index: number, line?: number, {height = false, name = 'children'}: { height?: boolean; name?: string } = {}): ReturnType<typeof childPlaceholder> {
  // (A named slot carries its name in a class of its own: the summary reads it as slots[].name.)
  const cls = slotClass(index), named = name === 'children' ? '' : ` __slotname-${name}`;
  // (height: the slot is as tall as the viewport, which stands for the height of the children passed: a summary reads
  // the root's height as a function of it, slotHeights. Its text has no height then, and still no width.)
  return {
    html: `<veriss-slot class="${cls}${named}"${Number.isInteger(line) ? ` data-veriss-src-line="${line}"` : ''}${height ? ' style="block-size:100vh"' : ''}>children</veriss-slot>`,
    boxes: {[`.${cls}`]: {overflow: 'visible', ...(height ? {intrinsicBlockSize: 0} : {})}},
    find: report => ({path: (report.elements ?? []).find(e => e.classes?.includes(cls) && !e.variant)?.path ?? null, name, ...(Number.isInteger(line) ? {line} : {})}),
  };
}
const blockContainers = new Set(['block', 'flow-root', 'list-item']);
/** The component's report with its slots read: U_LAYOUT_SLOT_SIZE where the children's width depends on them, else an OBLIGATION. */
export function checkSlots<R extends LayoutSummary>(report: R, slots: readonly { path: string | null; line?: number | undefined }[]): R & { obligations: SlotObligation[] } {
  const placed = slots.filter(x => x.path);
  const within = (path: string | undefined) => placed.find(x => path && (path === x.path || String(path).startsWith(`${x.path}/`)));
  const diagnostics = [], obligations = [];
  const label = (x: any) => x.name && x.name !== 'children' ? `<slot ${x.name}>` : '{children}';
  for (const d of report.diagnostics ?? []) {
    const x: any = within(d.path) ?? placed.find(y => d.needs?.some(n => n.path === y.path));
    if (!x) { diagnostics.push(d); continue; }
    // An accessibility finding on the box that stands for the children is about the placeholder's text: its colours are
    // the children's own check's; anything else (the component covers or clips them) is Unknown, as for a child's tag.
    if (a11yCode(d.code) && within(d.path)) {
      if (placeholderOnly(d) || (d.severity !== 'unknown' && d.severity !== 'error')) continue;
      diagnostics.push({code: 'U_A11Y_CHILD', severity: 'unknown', box: label(x), path: x.path, slot: x.name ?? 'children', ...(d.range ? {range: d.range} : {}), ...(Number.isInteger(x.line) ? {line: x.line} : {}),
        via: [{code: d.code, box: d.box, ...(d.path ? {path: d.path} : {})}],
        message: `${label(x)}: the layout affects the accessibility of the children passed here (${d.code}: ${d.message}), and the box that stands for them does not have their text or controls`});
      continue;
    }
    if (d.severity !== 'unknown') continue;
    diagnostics.push({...d, code: 'U_LAYOUT_SLOT_SIZE', slot: x.name ?? 'children', ...(/height/i.test(d.message) ? {axis: 'block'} : {}), ...(Number.isInteger(x.line) ? {line: x.line} : {}), message: `${label(x)}: the layout here depends on the size of the children passed (${d.message})`});
  }
  for (const x of placed) {
    const parent = x.path!.split('/').slice(0, -1).join('/'), at = {box: label(x), path: x.path, slot: (x as any).name ?? 'children', ...(Number.isInteger(x.line) ? {line: x.line} : {})};
    const styled = movingRules(report, x.path);
    if (styled.length) { diagnostics.push({code: 'U_LAYOUT_SLOT_SIZE', severity: 'unknown', ...at, message: `${label(x)}: a rule styles the box that stands for the children, which is not in the DOM (${styled.map(ruleText).join('; ')}), so where the children go is not known`}); continue; }
    const containers = (report.sizes ?? []).filter(row => row.path === parent);
    for (const row of (report.sizes ?? []).filter(row => row.path === x.path)) {
      const container = containers.find(c => overlaps(range(c.range), range(row.range)));
      // (A grid: the engine finds where the cell's width depends on the box that stands for the children, which has no
      // width; the children then take that cell. Where they lay out otherwise as an item, checkChildren finds it.)
      const why = container && !blockContainers.has(container.display!) && container.display !== 'grid' ? `the children are laid out in a ${container.display} container, each as an item of its own`
        : !same(affine(row.allocatedInlineSize), affine(row.inlineSize)) ? 'the children\'s block does not fill the width it is given' : null;
      if (why) { diagnostics.push({code: 'U_LAYOUT_SLOT_SIZE', severity: 'unknown', ...at, range: row.range, message: `${label(x)}: ${why}`}); continue; }
      const size = row.allocatedInlineSize;
      obligations.push({code: 'OBLIGATION', severity: 'info', ...at, range: row.range, size,
        message: `${label(x)}: the children passed must fit ${size.coefficient === '0' ? `${size.constant}px` : `${size.coefficient === '1' ? '' : `${size.coefficient} × `}the viewport${size.constant === '0' ? '' : size.constant.startsWith('-') ? ` - ${size.constant.slice(1)}px` : ` + ${size.constant}px`}`} at viewport ${row.range.minExact}px to ${row.range.maxExact}px; they are checked where they are passed`});
    }
  }
  return withDiagnostics(report, diagnostics, (row: any) => !within(row.path), {obligations: [...((report as any).obligations ?? []), ...obligations]});
}

/**
 * A summary that is Unknown at every host width, for a component that could not be summarized: its module did not
 * compile, it is part of a cycle (U_SUMMARY_CYCLE), it was not found. A parent that places it is U_LAYOUT_CHILD_HOST with
 * this reason.
 */
export function unknownSummary({component = 'Component', file = '', reason, max = 0, options, dependencies = []}: { component?: string; file?: string; reason: SummaryReason & { message?: string }; max?: number; options?: unknown; dependencies?: SummaryDependency[] } = {} as any): ComponentSummary {
  const analyzed = {min: 0, max, minInclusive: true, maxInclusive: true, minExact: '0', maxExact: String(max)};
  const why = {code: reason?.code ?? 'U_SUMMARY_STATE', box: reason?.box ?? 'component', ...(reason?.message ? {message: reason.message} : {}), ...(Number.isInteger(reason?.line) ? {line: reason.line} : {})};
  const body: any = {host: {analyzed, verified: [], violated: [], unknown: [{...analyzed, reason: why}]}, accessibility: {analyzed, verified: [], violated: [], unknown: [{...analyzed, reason: why}]}, root: {display: 'none', fills: false, inherits: null, block: null, intrinsic: null, paint: null}, slots: [], assumptions: [], dependencies: [...dependencies]};
  const fingerprint = sha256(canonical({version: 1, component, file, options: options ?? null, ...body}));
  return {version: 1, kind: 'summary', component, file, fingerprint, ...body};
}

// JSON with sorted keys, so equal inputs hash equally whatever order their keys were written in.
const canonical = (value: any): string => Array.isArray(value) ? `[${value.map(canonical).join(',')}]`
  : value && typeof value === 'object' ? `{${Object.keys(value).sort().filter(k => value[k] !== undefined).map((k): string => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`
  : JSON.stringify(value) ?? 'null';

// SHA-256 (FIPS 180-4) over the UTF-8 bytes; the core runs in browsers too, so it does not import node:crypto.
function sha256(text: string) {
  const bytes = new TextEncoder().encode(text), length = bytes.length, words = new Uint32Array(((length + 9 + 63) >> 6) << 4);
  for (let i = 0; i < length; i++) words[i >> 2] |= bytes[i] << (24 - (i % 4) * 8);
  words[length >> 2] |= 0x80 << (24 - (length % 4) * 8);
  words[words.length - 1] = length * 8; words[words.length - 2] = Math.floor(length / 0x20000000);
  const k = [], h: number[] = [];
  const frac = (x: number) => ((x - Math.floor(x)) * 0x100000000) >>> 0;
  for (let n = 2, found = 0; found < 64; n++) if (![...Array(n).keys()].slice(2).some(d => n % d === 0)) { if (found < 8) h.push(frac(Math.sqrt(n))); k.push(frac(Math.cbrt(n))); found++; }
  const w = new Uint32Array(64), rotr = (x: number, r: number) => (x >>> r) | (x << (32 - r));
  for (let block = 0; block < words.length; block += 16) {
    for (let t = 0; t < 64; t++) w[t] = t < 16 ? words[block + t] : (rotr(w[t - 2], 17) ^ rotr(w[t - 2], 19) ^ (w[t - 2] >>> 10)) + w[t - 7] + (rotr(w[t - 15], 7) ^ rotr(w[t - 15], 18) ^ (w[t - 15] >>> 3)) + w[t - 16];
    let [a, b, cc, d, e, f, g, hh] = h;
    for (let t = 0; t < 64; t++) {
      const t1 = (hh + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + k[t] + w[t]) >>> 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & cc) ^ (b & cc))) >>> 0;
      [hh, g, f, e, d, cc, b, a] = [g, f, e, (d + t1) >>> 0, cc, b, a, (t1 + t2) >>> 0];
    }
    h.splice(0, 8, ...[a, b, cc, d, e, f, g, hh].map((x, i) => (x + h[i]) >>> 0));
  }
  return h.map(x => x.toString(16).padStart(8, '0')).join('');
}
