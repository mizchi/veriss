// Critical CSS: the rules a page's first view needs, for every viewport in the usual smartphone and PC ranges.
//
// An element is in the critical path when, in some viewport of some profile, its border box may start above the fold
// (blockStart < viewport height at the initial scroll). Its rules (in any state), its ancestors' and the at-rules
// around them are kept. Everything not proven to stay out of the first view is kept too: an element whose layout the
// analysis did not decide (Unknown, no box, inline text), an element outside plain block flow (a flex or grid item, a
// float, an absolutely positioned box: its size can move what is above it), and an element below an ancestor whose
// painting depends on its height (a background image or gradient).
//
// Text: with font files (options.textMetrics from loadTextMetrics, options.fonts), each text leaf is measured with the
// font its computed style names, and laid out at the size its characters need. A free string (text: free in data-veriss,
// a bounded one with max-length there, or the adapters' '…' for an expression) may be any length: it is laid out
// empty (0 x 0), the least it can take. In plain block flow a longer text only pushes what follows it further down,
// so that is the case in which the most can start in the first view (a block container that centres or ends its
// content, align-content, is not plain block flow: there a longer text moves what is before it up).
//
// The first view drawn with the critical CSS alone
// is then the first view drawn with all of it (e2e/layout-critical-css.spec.mjs checks it in Chromium, Firefox and WebKit).
import postcss from 'postcss';
import {mayStartAboveFold} from './first-view-geometry.ts';
import {parse, serialize} from 'parse5';
import {analyzeHTML, htmlBoxTree} from './html.ts';
import {compileSelector, matches, PARENT} from './layout/selectors.ts';
import {readVerissAttribute, verissValue} from './veriss-attribute.ts';
import type {LayoutOptions, LayoutScrollbarProfile} from './layout-contracts.ts';
import type { Box } from './layout/types.ts';
import type { SelectorPart } from './layout/types.ts';
import type { HtmlNode, SizeRow } from './layout/types.ts';

/** A viewport range of first views (an inline range and a height range) and the scrollbars of its platforms. */
export interface FirstViewProfile {
  name: string;
  viewport: {min: number; max: number; height: {min: number; max: number}};
  scrollbars?: readonly LayoutScrollbarProfile[];
  /** Scrollbar profiles added when the CSS uses viewport units (vw, vi, vmin, vmax include the scrollbar). */
  viewportUnits?: readonly LayoutScrollbarProfile[];
}
export interface ShiftCandidate {
  profile: string;
  code: 'E_LAYOUT_HOVER_SHIFT' | 'E_LAYOUT_ANIMATION_SHIFT' | 'E_LAYOUT_CAROUSEL_SHIFT' | 'W_LAYOUT_FOCUS_SHIFT';
  triggerPath: string;
  message: string;
}
export interface ShiftTarget {
  name: string;
  path: string;
  candidates: ShiftCandidate[];
}
export interface CriticalPath {
  /** Retained rules in CSS source order, with 1-based coordinates in the supplied stylesheet.
   * paths is null for rules retained without an element-level match. */
  rules: {rule: string; line: number; column: number; context: string[]; paths: string[] | null}[];
  contracts: ShiftTarget[];
}
export interface CriticalCSS {
  criticalPath?: CriticalPath;
  /** The rules the first view needs, in their source order, inside the at-rules that wrap them. */
  css: string;
  /** The other rules (to load after the first view), inside the same at-rules. */
  rest: string;
  kept: number;
  dropped: number;
  profiles: {name: string; status: 'verified' | 'violated' | 'unknown'; unknown: {code: string; message: string}[]}[];
  elements: {path: string; tag: string; classes: string[]; critical: boolean; reason?: string}[];
}
/** The critical CSS of a whole HTML document: what is not proven to stay out of the first view is kept. */
export type CriticalOptions = Omit<LayoutOptions, 'viewport'> & {css: string; profiles?: readonly FirstViewProfile[]; name?: string; explain?: boolean};


/** The usual first-view ranges: smartphones (portrait) and PCs. Scrollbars: overlay on phones; overlay or classic on PCs. */
// A classic PC scrollbar (15px in Chrome and Safari, 17px in Firefox on Windows) narrows the layout by its width: the PC
// range starts 17px lower with overlay scrollbars, which covers it for every length but the viewport units (vw, vi,
// vmin, vmax, which include the scrollbar): with those the classic profiles are analyzed as they are.
/** Smartphones (320–430 × 568–932, overlay scrollbars) and PCs (1263–1920 × 720–1080: 1280px less a classic scrollbar). */
export const firstViewProfiles: readonly FirstViewProfile[] = [
  {name: 'smartphone', viewport: {min: 320, max: 430, height: {min: 568, max: 932}}, scrollbars: [{name: 'overlay', inlineSize: 0, blockSize: 0}]},
  {name: 'pc', viewport: {min: 1263, max: 1920, height: {min: 720, max: 1080}}, scrollbars: [{name: 'overlay', inlineSize: 0, blockSize: 0}],
    viewportUnits: [{name: 'classic-15', inlineSize: 15, blockSize: 15}, {name: 'classic-17', inlineSize: 17, blockSize: 17}]},
];
const viewportUnit = /(?:^|[^\w.-])-?(?:\d*\.)?\d+(?:[sld]?v(?:w|i|min|max))\b/i;

const blockLevel = new Set(['block', 'flow-root', 'list-item']);
const startAligned = new Set(['normal', 'start', 'flex-start', 'stretch', 'baseline', 'first baseline', 'safe start']);

// Mark text leaves for sizing contracts and collect the selector subjects used by SVG paint.
function prepareDocument(html: string) {
  const document = parse(/^\s*<!doctype/i.test(html) ? html : `<!doctype html>${html}`);
  const leaves: { marker: string; free: boolean }[] = [];
  // htmlBoxTree models SVG as a replaced box. Index possible selector subjects inside it, including
  // defs outside the first view that an in-view <use> or paint server can reference.
  const svg = {tag: new Set(), id: new Set(), class: new Set(), inlineInk: false};
  const visit = (node: HtmlNode, inSVG = false) => {
    let svgPaint = inSVG || node.tagName === 'svg';
    for (const child of node.childNodes ?? []) if (child.tagName) {
      if (visit(child, inSVG || node.tagName === 'svg')) svgPaint = true;
    }
    // Include SVG ancestors as well: inherited colour or a custom property can paint a
    // referenced gradient even when the element that defines it is below the fold.
    if (svgPaint && node.tagName) {
      svg.tag.add(node.tagName.toLowerCase());
      for (const {name, value} of node.attrs!) {
        if (inSVG || node.tagName === 'svg') {
          if ((name === 'style' && inlinePaintsOutsideBox(value)) || (name === 'filter' && value.trim().toLowerCase() !== 'none')) svg.inlineInk = true;
        }
        if (name === 'class') for (const c of value.split(/\s+/)) svg.class.add(c);
        if (name === 'id') svg.id.add(value);
      }
    }
    if (!node.tagName || ['html', 'head', 'body', 'script', 'style', 'template', 'textarea', 'title'].includes(node.tagName)) return svgPaint;
    const kids = node.childNodes ?? [];
    if (!kids.length || !kids.every((k: HtmlNode) => k.nodeName === '#text') || !kids.some((k: HtmlNode) => k.value!.trim())) return svgPaint;
    const marker = `__vtext${leaves.length}`, attrs = node.attrs, cls = attrs!.find((a: { name: string; value: string }) => a.name === 'class');
    if (cls) cls.value = `${cls.value} ${marker}`.trim(); else attrs!.push({name: 'class', value: marker});
    const declared = readVerissAttribute(attrs!.find((a: { name: string; value: string }) => a.name === 'data-veriss')?.value ?? '').values;
    leaves.push({marker, free: declared.text === 'free' || declared.maxLength !== undefined || kids.some((k: HtmlNode) => k.value!.includes('…'))});
    return svgPaint;
  };
  visit(document);
  return {html: serialize(document), leaves, svg};
}
// A contract for a measured text leaf (the same reading of the computed font as the adapters' measuredContract).
function measured(facts: any, textMetrics: any, fonts: { Roboto: { file: string } } | undefined) {
  const px = (v: string) => /^\d+(?:\.\d+)?px$/.test(String(v)) ? Number(String(v).slice(0, -2)) : undefined;
  const family = Object.keys(fonts ?? {}).find(name => name.toLowerCase() === String(facts.family).replace(/["']/g, '').split(',')[0].trim().toLowerCase());
  const size = px(facts.size), lineHeight = px(facts.lineHeight) ?? (/^\d+(?:\.\d+)?$/.test(String(facts.lineHeight)) && size ? Number(facts.lineHeight) * size : undefined);
  const weight = facts.weight === 'normal' ? 400 : facts.weight === 'bold' ? 700 : /^\d+$/.test(String(facts.weight)) ? Number(facts.weight) : undefined;
  if (!textMetrics || !family || !size || !lineHeight || !weight || facts.style !== 'normal' || facts.letterSpacing !== 'normal') return null;
  const wrap = ['nowrap', 'pre'].includes(facts.whiteSpace) ? 'nowrap' : ['normal', 'pre-line', 'pre-wrap'].includes(facts.whiteSpace) ? 'normal' : null;
  if (!wrap) return null;
  try { return textMetrics.resolveBoxes({x: {text: {font: {family, size, lineHeight, weight}, content: facts.text, ...(facts.lang ? {lang: facts.lang} : {}), ...(wrap === 'normal' && facts.overflowWrap && facts.overflowWrap !== 'normal' ? {overflowWrap: facts.overflowWrap} : {})}, wrap}}).x; } catch { return null; }
}
const paintsByHeight = /background(?:-image)?\s*:[^;]*(?:url\(|gradient\()|mask(?:-image)?\s*:|border-image\s*:/i;

// These paints can be visible above an element whose border box is below the fold.
const inkProperty = /^(?:(?:-webkit-)?(?:box-shadow|filter)|outline(?:-style|-width|-offset)?|text-shadow)$/i;
function paintsOutsideBox(decl: any) {
  if (decl.type !== 'decl' || !inkProperty.test(decl.prop)) return false;
  const value = decl.value.trim().toLowerCase();
  if (/^(?:none|initial)$/.test(value)) return false;
  if (/box-shadow$/i.test(decl.prop) && !/(?:var|env|attr)\(/.test(value)) {
    return !postcss.list.comma(value).every(shadow => postcss.list.space(shadow).includes('inset'));
  }
  return true;
}

function inlinePaintsOutsideBox(style: string | undefined) {
  if (!style || !/shadow|outline|filter/i.test(style)) return false;
  try { return postcss.parse(style).nodes.some(paintsOutsideBox); } catch { return true; }
}

export function extractCriticalCSS(html: string, options: CriticalOptions & {explain: true}): CriticalCSS & {criticalPath: CriticalPath};
export function extractCriticalCSS(html: string, options: CriticalOptions): CriticalCSS;
export function extractCriticalCSS(source: string, {css, profiles = firstViewProfiles, explain = false, name = 'page', textMetrics, fonts, ...options}: any = {}): any {
  if (typeof css !== 'string') throw new TypeError('css is required');
  // Text leaves: measured with the fonts (a first analysis reports each one's computed font), free strings at 0 x 0.
  const {html, leaves, svg} = prepareDocument(source);
  const boxes = {...(options.boxes ?? {})}, texts = [];
  const empty = {minInlineSize: 0, intrinsicBlockSize: 0};
  if (leaves.length) {
    const first: any = analyzeHTML(html, {...options, name, css, viewport: profiles[0].viewport, scrollbars: profiles[0].scrollbars, boxes: {...Object.fromEntries(leaves.map(l => [`.${l.marker}`, empty])), ...boxes}, reportTextFonts: true, $textFontsOnly: true});
    const factsOf = new Map((first.textFonts ?? []).filter((f: any) => f && !f.varied).flatMap((f: any) => (f.classes ?? []).filter((c: string) => /^__vtext\d+$/.test(c)).map((c: string) => [c, f])));
    for (const leaf of leaves) {
      const key = `.${leaf.marker}`;
      if (boxes[key]) continue;
      if (leaf.free) { boxes[key] = empty; texts.push({marker: leaf.marker, sized: 'free: laid out empty (it may grow without bound)'}); continue; }
      const contract = factsOf.has(leaf.marker) ? measured(factsOf.get(leaf.marker), textMetrics, fonts) : null;
      if (contract) { boxes[key] = contract; texts.push({marker: leaf.marker, sized: `measured with ${contract.font?.family ?? 'the font'}`}); }
      else texts.push({marker: leaf.marker, sized: 'not measured (no font file for its computed font, or a style the measurement does not model): its layout stays Unknown'});
    }
  }
  // The element tree, with the paths the analysis gives its rows (name/0/1 …) and parent links for selector matching.
  const {tree} = htmlBoxTree(html), treeBoxes: Box[] = [];
  const walk = (box: Box, path: string, parent?: Box) => {
    box.path = path; if (parent) box[PARENT] = parent; treeBoxes.push(box);
    (box.children ?? []).forEach((c: Box, i: number) => walk(c, `${path}/${i}`, box));
    (box.inline ?? []).forEach((c, i: number) => walk(c, `${path}/inline-${i}`, box));
  };
  walk(tree, name);
  const sheet = postcss.parse(css);
  // Rules that may paint an element by its height (a background image or gradient sizes with the element's box).
  const selectors = new Map<string, any>();
  function selectorFor(source: string) {
    if (!selectors.has(source)) {
      try { selectors.set(source, compileSelector(source)); } catch { selectors.set(source, null); }
    }
    return selectors.get(source);
  }
  // Only a missing required tag, ID or class rules out a match in the omitted subtree. :has()
  // can also select an HTML ancestor or sibling through a descendant inside SVG.
  const mayUseSVG = (rule: any) => svg.tag.size > 0 && rule.selectors.some((source: string) => {
    const sel = selectorFor(source);
    return !sel || /:has\(/i.test(source) || !sel.parts.some((p: SelectorPart) =>
      ['tag', 'id', 'class'].includes(p.kind) && p.value !== '*' && !(svg as any)[p.kind].has(p.value));
  });
  const ruleMatch = (rule: any, box: Box) => {
    let uncertain = false;
    for (const source of rule.selectors) {
      const sel = selectorFor(source);
      if (!sel) { uncertain = true; continue; }
      const state = new Set([sel.state, sel.pseudoElement && `::${sel.pseudoElement}`].filter(Boolean));
      try { if (matches(sel, box, state)) return true; } catch { uncertain = true; }
    }
    return uncertain ? null : false;
  };
  const styleRules: import('postcss').Rule[] = []; sheet.walkRules(rule => { if (rule.parent?.type !== 'atrule' || !/^(?:keyframes|-webkit-keyframes|font-face|page)$/i.test(rule.parent.name)) styleRules.push(rule); });
  const paintsBelow = (box: Box) => styleRules.some(rule => paintsByHeight.test(rule.toString()) &&
    (ruleMatch(rule, box) !== false || (svg.tag.size && /:has\(/i.test(rule.selector))));

  const critical = new Map<Box, string>(), profileResults = [];
  const contracts = new Map();
  if (explain) for (const box of treeBoxes) {
    const key = verissValue(box.attributes?.['data-veriss'], 'noshift');
    if (key) contracts.set(box.path, {name: key, path: box.path, candidates: []});
  }
  const mark = (box: Box, reason: string) => { if (!critical.has(box)) critical.set(box, reason); };
  for (const profile of profiles) {
    const scrollbars = profile.viewportUnits && viewportUnit.test(css) ? [...(profile.scrollbars ?? []), ...profile.viewportUnits] : profile.scrollbars ?? options.scrollbars;
    const report = analyzeHTML(html, {...options, name, css, viewport: profile.viewport, scrollbars, ...(Object.keys(boxes).length ? {boxes} : {})});
    if (contracts.size) for (const d of [...report.diagnostics, ...(report.layoutWarnings ?? [])]) {
      const target = contracts.get(d.path);
      const triggerPath = (d as any).hoveredPath ?? (d as any).animatedPath ?? (d as any).carouselPath ?? (d as any).focusedPath;
      if (target && triggerPath && ['E_LAYOUT_HOVER_SHIFT', 'E_LAYOUT_ANIMATION_SHIFT', 'E_LAYOUT_CAROUSEL_SHIFT', 'W_LAYOUT_FOCUS_SHIFT'].includes(d.code)) {
        target.candidates.push({profile: profile.name, code: d.code, triggerPath, message: d.message});
      }
    }
    const unknown = report.diagnostics.filter(d => d.severity === 'unknown');
    profileResults.push({name: profile.name, status: report.status, unknown: unknown.map(d => ({code: d.code, message: d.message}))});
    // Unknown anywhere: positions are not decided, so nothing is proven to stay below the fold in this profile.
    if (unknown.length) { for (const box of treeBoxes) mark(box, `${profile.name}: the layout is Unknown (${unknown[0]?.code ?? 'U_LAYOUT'})`); continue; }
    const rows = new Map();
    for (const row of report.sizes ?? []) { if (!rows.has(row.path)) rows.set(row.path, []); rows.get(row.path).push(row); }
    const inBlockFlow = (box: Box) => { const own = rows.get(box.path); return own?.length && own.every((r: SizeRow) => blockLevel.has(String(r.display)) && startAligned.has(String(r.alignContent ?? 'normal')) && ['static', 'relative'].includes(String(r.position ?? 'static')) && [undefined, 'none'].includes(r.float)); };
    for (const box of treeBoxes) {
      const own = rows.get(box.path);
      if (!own?.length) { mark(box, `${profile.name}: no laid-out box (hidden, inline or not analyzed)`); continue; }
      if (own.some(mayStartAboveFold)) { mark(box, `${profile.name}: may start in the first view`); continue; }
      // Below the fold: dropping its rules may only change what follows it, in plain block flow all the way up.
      for (let b = box; b; b = b[PARENT]) {
        if (!inBlockFlow(b)) { mark(box, `${profile.name}: ${b === box ? 'it is' : `its ancestor ${b.path} is`} not in plain block flow, so its size can move what is above it`); break; }
        if (b !== box && paintsBelow(b)) { mark(box, `${profile.name}: its ancestor ${b.path} paints a background that sizes with its height`); break; }
      }
    }
  }
  // An outer shadow, outline or filter can reach the viewport from below it. Preserve its
  // source subtree (the shape being painted) and preceding flow boxes (the source position).
  // This also covers below-fold sources that would move upwards if an earlier rule were deferred.
  const inkRules = new Set();
  let anyInkTarget = false;
  sheet.walkDecls(decl => {
    if (!paintsOutsideBox(decl)) return;
    const rule: any = decl.parent;
    if (rule.type !== 'rule' || /^(?:-webkit-)?keyframes$/i.test(rule.parent?.name) ||
        (svg.tag.size && /:has\(/i.test(rule.selector))) anyInkTarget = true;
    else inkRules.add(rule);
  });
  const inkSelectors = [...inkRules];
  const inkInSVG = svg.inlineInk || inkSelectors.some(mayUseSVG);
  const insideInk = new Set<Box>();
  let lastInk = -1;
  for (const [i, box] of treeBoxes.entries()) {
    if (anyInkTarget || insideInk.has(box[PARENT]) || inlinePaintsOutsideBox(box.inlineStyle) || (box.tag === 'svg' && inkInSVG) ||
        inkSelectors.some(rule => ruleMatch(rule, box) !== false)) {
      insideInk.add(box);
      lastInk = i;
    }
  }
  for (let i = 0; i <= lastInk; i++) mark(treeBoxes[i], 'its size or position can affect paint extending outside a border box');
  // Ancestors of a critical element are critical (their rules size and paint it).
  for (const box of [...critical.keys()]) for (let a = box[PARENT]; a; a = a[PARENT]) mark(a, 'an ancestor of a critical element');
  const criticalBoxes = [...critical.keys()];

  // Keep a style rule when a selector may match a critical element (in any state; an unsupported selector is kept).
  let kept = 0, dropped = 0;
  const rules: any[] = [];
  const group = /^(?:media|supports|container|layer|scope|starting-style|document|-moz-document)$/i;
  const atRule = (node: any) => `@${node.name}${node.params ? ' ' + node.params : ''}`;
  // Partition once, so the trace describes exactly the decision that emitted each source rule.
  const partition = (source: any, criticalSheet: any, restSheet: any, context: any) => {
    for (const node of source.nodes) {
      if (node.type === 'comment') continue;
      if (node.type === 'atrule' && group.test(node.name) && node.nodes) {
        const first = node.clone({nodes: []}), later = node.clone({nodes: []});
        partition(node, first, later, explain ? [...context, atRule(node)] : context);
        // Even an empty named layer establishes the precedence of later blocks with that name.
        const reservesLayer = node.name.toLowerCase() === 'layer' && node.params.trim() !== '';
        if (first.nodes.length || reservesLayer) criticalSheet.append(first);
        if (explain && reservesLayer && !first.nodes.length) {
          const {line, column} = node.source.start;
          rules.push({rule: atRule(node), line, column, context, paths: null});
        }
        if (later.nodes.length) restSheet.append(later);
        continue;
      }
      let keep = true, paths = null;
      if (node.type === 'rule') {
        if (!mayUseSVG(node) && !node.nodes.some((n: any) => n.type === 'rule' || n.type === 'atrule')) {
          if (explain) {
            const hits = criticalBoxes.map(box => ruleMatch(node, box));
            keep = hits.some(hit => hit !== false);
            if (!hits.includes(null)) paths = criticalBoxes.filter((_, i) => hits[i]).map(box => box.path);
          } else keep = criticalBoxes.some(box => ruleMatch(node, box) !== false);
        }
        if (keep) kept++; else dropped++;
      }
      (keep ? criticalSheet : restSheet).append(node.clone());
      if (explain && keep && (node.type === 'rule' || node.type === 'atrule')) {
        const {line, column} = node.source.start;
        rules.push({rule: node.type === 'rule' ? node.selector : atRule(node), line, column, context, paths});
      }
    }
  };
  const criticalSheet = sheet.clone({nodes: []}), restSheet = sheet.clone({nodes: []});
  partition(sheet, criticalSheet, restSheet, []);
  return {
    css: criticalSheet.toString().trim(), rest: restSheet.toString().trim(), kept, dropped,
    profiles: profileResults, texts,
    ...(explain ? {criticalPath: {rules, contracts: [...contracts.values()]}} : {}),
    elements: treeBoxes.map(box => ({path: box.path, tag: box.tag, classes: (box.classes ?? []).filter((c: string) => !/^__vtext\d+$/.test(c)), critical: critical.has(box), ...(critical.has(box) ? {reason: critical.get(box)} : {})})),
  };
}
