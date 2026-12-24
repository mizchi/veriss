// At a fixed viewport height each projected convex region is an exact width interval.
// Every rectangle field in that interval is affine in width.
import {analyzeHTML} from './html.ts';
import {createLayoutIR} from './layout-contract.ts';
import {rational} from './layout/smt.ts';
import {add, at, cells, cmp, contains, div, exact, integerIn, intersect, midpoint, minus, mul, number, q, serializeRange, sub} from './layout/linear.ts';
import type {LayoutOptions, LayoutSummary, LayoutRange, LayoutRectangle} from './layout-contracts.ts';
import type {Rational} from './layout/linear.ts';
import type { SerializedRange } from './layout/linear.ts';
import type { SerializedExpression } from './layout/region.ts';

export interface DiffOptions {
  before: string;
  after: string;
  targets: string[];
  viewport: {min: number; max: number; height: number};
  boxes?: LayoutOptions['boxes'];
}
export interface Shortfall {code: string; box: string; path: string; axis: 'inline' | 'block'; required: string; available: string; shortfall: string}
export interface LayoutChange {
  target: string;
  fields: (keyof LayoutRectangle | 'presence')[];
  range: LayoutRange;
  witness: {width: string; before: Record<keyof LayoutRectangle, string> | null; after: Record<keyof LayoutRectangle, string> | null; shortfalls: {before: Shortfall[]; after: Shortfall[]}};
}
export interface LayoutDiff {
  version: 1;
  status: 'equal' | 'changed' | 'unknown';
  viewport: DiffOptions['viewport'];
  before: Pick<LayoutSummary, 'status' | 'diagnostics'>;
  after: Pick<LayoutSummary, 'status' | 'diagnostics'>;
  changes: LayoutChange[];
  shots: {width: number; height: number}[];
  reasons: string[];
  assumptions: string[];
}


const fields = ['inlineStart', 'blockStart', 'inlineSize', 'blockSize'];
const rangeOf = (range: SerializedRange) => ({...range, min: rational(range.minExact), max: rational(range.maxExact)});
const budgets = {targets: 128, comparisons: 500000};

function atHeight(field: SerializedExpression, height: Rational) {
  return {a:rational(field.coefficient), b:add(rational(field.constant),mul(height,rational(field.heightCoefficient ?? '0')))};
}

function rectangleAtHeight(row: any, height: Rational) {
  const rect = row.layoutRect === undefined ? row.rect : row.layoutRect;
  if (!rect || fields.some(key => !rect[key])) return null;
  return Object.fromEntries(fields.map(key => [key, atHeight(rect[key], height)]));
}

function targetRows(ir: any, hiddenBoxes: any, target: string, height: Rational) {
  const matches = ir.elements.filter((el: any) => el.id === target);
  if (matches.length !== 1) throw new Error(`Target #${target} matched ${matches.length} elements`);
  const path = matches[0].path;
  const rows = ir.boxes.filter((row: any) => row.path === path).map((row: any) => ({range: rangeOf(row.range), rect: rectangleAtHeight(row, height)}));
  const hidden = hiddenBoxes.filter((row: any) => path === row.path || path.startsWith(row.path + '/')).map((row: any) => rangeOf(row.range));
  return {rows, hidden};
}

function rectAt(state: any, width: Rational) {
  const matches = state.rows.filter((row: any) => contains(row.range, width));
  const hidden = state.hidden.some((range: any) => contains(range, width));
  if (matches.length === 1 && matches[0].rect && !hidden) return matches[0].rect;
  if (!matches.length && hidden) return null;
  throw new Error('Incomplete or ambiguous target geometry');
}

const values = (rect: any, width: Rational) => rect && Object.fromEntries(fields.map(key => [key, exact(at(rect[key], width))]));
function shortfalls(report: LayoutSummary, width: Rational, height: Rational) {
  const failures = [];
  for (const check of report.checks) {
    if (!check.enforced || !contains(rangeOf(check.range), width)) continue;
    const available = at(atHeight(check.available,height),width), required = at(atHeight(check.required,height),width);
    if (cmp(required,available) > 0) failures.push({code:check.code,box:check.box,path:check.path,axis:check.axis,
      required:exact(required),available:exact(available),shortfall:exact(sub(required,available))});
  }
  return failures;
}

function changedRanges(domain: any, left: any, right: any, spend: (count: number) => void) {
  const bounds = [];
  for (const state of [left, right]) {
    for (const r of [...state.hidden, ...state.rows.map((row: any) => row.range)]) bounds.push(r.min, r.max);
  }
  spend(left.rows.length * right.rows.length);
  for (const a of left.rows) for (const b of right.rows) {
    const common = intersect(a.range, b.range);
    if (!common || !a.rect || !b.rect) continue;
    for (const key of fields) {
      const delta = minus(b.rect[key], a.rect[key]);
      if (!delta.a.n) continue;
      const root = div(sub(q(0), delta.b), delta.a);
      if (contains(common, root)) bounds.push(root);
    }
  }
  const parts = cells(domain, bounds), groups: any[] = [];
  spend(parts.length * (1 + left.rows.length + right.rows.length + left.hidden.length + right.hidden.length));
  for (const part of parts) {
    // After partitioning at every zero and region boundary, equality is constant on this cell.
    const p = midpoint(part), a = rectAt(left, p), b = rectAt(right, p);
    const changed = a && b ? fields.filter(key => cmp(at(a[key], p), at(b[key], p)) !== 0) : a === b ? [] : ['presence'];
    if (!changed.length) continue;
    const prev = groups.at(-1);
    if (prev && !cmp(prev.range.max, part.min) && (prev.range.maxInclusive || part.minInclusive) && prev.fields.join() === changed.join()) {
      prev.range.max = part.max;
      prev.range.maxInclusive = part.maxInclusive;
    } else groups.push({range: {...part}, fields: changed});
  }
  return groups;
}

/** Compare unscrolled border boxes of named IDs in a single static HTML document, in its default state. */
export function diffLayout(html: string, {before, after, targets, viewport, boxes}: DiffOptions): LayoutDiff {
  if ([html,before,after].some(x => typeof x !== 'string') || !Array.isArray(targets) || !targets.length ||
      targets.length > budgets.targets || targets.some(id => typeof id !== 'string' || !id) || new Set(targets).size !== targets.length)
    throw new TypeError('Supply HTML, two CSS strings, and distinct target IDs');
  if (!viewport || ![viewport.min, viewport.max, viewport.height].every(n => Number.isFinite(n) && n > 0) || viewport.min > viewport.max)
    throw new TypeError('Supply a positive width range and a fixed height');
  const options = {name:'Diff', reportHiddenBoxes:true, viewport:{...viewport, height:{min:viewport.height, max:viewport.height}},
    scrollbars:[{name:'overlay', inlineSize:0, blockSize:0}], boxes};
  const reports = [before, after].map(css => analyzeHTML(html, {...options, css}));
  const endpoint = (r: LayoutSummary) => ({status:r.status, diagnostics:r.diagnostics});
  const result: any = {version:1, viewport:{...viewport}, before:endpoint(reports[0]), after:endpoint(reports[1]),
    changes:[], shots:[], reasons:[], assumptions:[...new Set(reports.flatMap(r => r.assumptions))]};
  try {
    const [a,b] = reports.map(r => createLayoutIR(r, {pageScroll:true}));
    const problems = [...a.diagnostics, ...b.diagnostics].map(d => d.message);
    if (!a.complete || !b.complete || a.cases.length !== 1 || b.cases.length !== 1 || a.errors.length || b.errors.length)
      return {...result,status:'unknown',reasons:[...new Set(problems.length ? problems : ['Incomplete layout or unsupported endpoint error'])]};
    let remaining = budgets.comparisons;
    const spend = (count: number) => { remaining -= count; if (remaining < 0) throw new Error('Layout diff comparison limit exceeded'); };
    const height = q(viewport.height), widths = new Set<number>(), changes = [];
    for (const target of targets) {
      const left = targetRows(a, reports[0].hiddenBoxes, target, height), right = targetRows(b, reports[1].hiddenBoxes, target, height);
      for (const group of changedRanges(rangeOf(a.scope.viewport), left, right, spend)) {
        const integer = integerIn(group.range), width = integer ?? midpoint(group.range);
        spend(reports[0].checks.length + reports[1].checks.length);
        changes.push({target, fields:group.fields, range:serializeRange(group.range), witness:{
          width:exact(width), before:values(rectAt(left,width),width), after:values(rectAt(right,width),width),
          shortfalls:{before:shortfalls(reports[0],width,height),after:shortfalls(reports[1],width,height)}}});
        if (integer && Number.isSafeInteger(viewport.height)) widths.add(number(integer));
      }
    }
    return {...result,status:changes.length ? 'changed' : 'equal',changes,
      shots:[...widths].sort((x: number,y: number) => x-y).map(width => ({width,height:viewport.height}))};
  } catch (error: any) {
    return {...result,status:'unknown',reasons:[error.message]};
  }
}
