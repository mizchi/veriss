import {experimentalRules,applyExperimentalRules} from './experimental-rules.ts';
import type { Report } from './layout/types.ts';
import {normalizeTree} from './tree.ts';
import {analyzeBoxTree,reportStatus} from './layout/engine.ts';
import {validateOptions,lightCustomElements} from './layout/input.ts';
import type {LayoutOptions, LayoutSummary} from './layout-contracts.ts';
import type { Finding, SizeRow } from './layout/types.ts';
import type { SerializedExpression } from './layout/region.ts';
import type { BoundsPiece } from './layout/types.ts';
import type { Box } from './layout/types.ts';

// A text contract's intrinsic sizes (minInlineSize, maxInlineSize) are the most a browser may take; where it may take
// less (intrinsicLow: a width the exact fit rule does not decide), a layout that took them (a grid track, a flex item, a
// shrink-to-fit or fit-content box, an automatic table column) is laid out again at the least, and every box whose
// geometry or findings differ between the two is Unknown: a width or a line count steps inside the range (found in
// review: office's min-content column, red id in it).
// (At the least, a text at its own least max-content width or wider takes one line, as at the most.)
const lowered=(contract: unknown): any=>{
  if(!contract || typeof contract!=='object') return contract;
  const {intrinsicLow,...rest}: any=contract, profile=rest.intrinsicBlockSize, max=intrinsicLow?.maxInlineSize;
  const upTo=(list: ({ atLeastInlineSize: number; blockSize?: number | null; lines?: number | null })[],last: { atLeastInlineSize: number; blockSize?: number; lines?: number })=>[...list.filter(entry=>entry.atLeastInlineSize<max),{...last,atLeastInlineSize:max}].filter((entry,i,all)=>!i || JSON.stringify({...entry,atLeastInlineSize:0})!==JSON.stringify({...all[i-1],atLeastInlineSize:0}));
  const oneLine=Array.isArray(profile) && max!==undefined ? {intrinsicBlockSize:upTo(profile,profile.at(-1)),...(rest.textMetrics?.kind==='lines' ? {textMetrics:{...rest.textMetrics,profile:upTo(rest.textMetrics.profile,rest.textMetrics.profile.at(-1))}} : {})} : null;
  return {...rest,...(intrinsicLow ? intrinsicLow : {}),...(oneLine ?? {}),...(rest.edgeContract ? {edgeContract:lowered(rest.edgeContract)} : {}),...(rest.textRuns ? {textRuns:rest.textRuns.map(lowered)} : {})};
};
// A finding's identity across analyses, and a report's findings, warnings and notes by kind.
const keyOf=(d: Finding)=>JSON.stringify([d.code,d.path ?? d.box ?? null,d.severity ?? null,d.axis ?? null]);
const lists=(r: Report | null | undefined): Record<string, Finding[]>=>({diagnostics:r?.diagnostics ?? [],layoutWarnings:r?.layoutWarnings ?? [],integrity:r?.integrity?.warnings ?? [],accessibility:[...(r?.accessibility?.warnings ?? []),...(r?.accessibility?.notes ?? [])]});
// Marks every path whose geometry or findings differ between a report and its re-analysis at least sizes (low: null when
// that failed, and then everything the report decides).
function compared(report: Report,low: Report | null,mark: (path: string,box: string | null,what: string,row?: SizeRow) => void,widths: Map<any, any>,keys: unknown[] | null) {
  for(const row of low?.sizes ?? []) if(row.rect && row.contentInlineSize) { if(!widths.has(row.path)) widths.set(row.path,[]); widths.get(row.path).push({range:JSON.stringify(row.range),width:row.contentInlineSize,keys}); }
  const group=(rows: (SizeRow | BoundsPiece)[] | undefined,key: any)=>{ const m=new Map<any, any[]>(); for(const row of rows ?? []) { const k=key(row); m.set(k,[...(m.get(k) ?? []),row]); } return m; };
  const same=(a: string[] | { fits: boolean; overflows: boolean; stable: boolean } | null,b: string[] | { fits: boolean; overflows: boolean; stable: boolean } | null)=>JSON.stringify(a)===JSON.stringify(b);
  // Every box's rect (position and size on both axes), per viewport range.
  const rectOf=(rows: SizeRow[])=>rows.map((row: SizeRow)=>JSON.stringify([row.range,row.heightRange ?? null,row.rect ?? null])).sort();
  const lowSizes=group(low?.sizes,(row: SizeRow)=>row.path);
  const blockOf=(rows: SizeRow[])=>rows.map((row: SizeRow)=>JSON.stringify([row.range,row.heightRange ?? null,row.rect?.blockStart ?? null,row.rect?.blockSize ?? null])).sort();
  for(const [path,rows] of group(report.sizes,(row: SizeRow)=>row.path)) if(rows.some((row: SizeRow)=>row.rect) && (!low || !same(rectOf(rows),rectOf(lowSizes.get(path) ?? []))))
    mark(path,rows[0].box,!low || !same(blockOf(rows),blockOf(lowSizes.get(path) ?? [])) ? 'its box (block)' : 'its box',rows.find((row: SizeRow)=>row.rect));
  // Inline bounds (inline boxes inside text).
  const boundOf=(rows: BoundsPiece[])=>rows.map((row: BoundsPiece)=>JSON.stringify(row)).sort();
  const lowBounds=group(low?.inlineBounds,(row: BoundsPiece)=>row.path);
  for(const [path,rows] of group(report.inlineBounds,(row: BoundsPiece)=>row.path)) if(!low || !same(boundOf(rows),boundOf(lowBounds.get(path) ?? []))) mark(path,rows[0].box,'its inline bounds');
  // Findings, warnings and notes (layout, integrity, accessibility): any that only one of the two has.
  const ours: Record<string, Finding[]>=lists(report),theirs: Record<string, Finding[]>=lists(low);
  for(const kind of Object.keys(ours)) {
    const mine=new Set(ours[kind].map(keyOf)),other=new Set(theirs[kind].map(keyOf));
    // (A finding on both sides must agree in everything but its message: its region and its amount, a hover shift of
    // 38.484375px at the most that is 38.171875px in Chromium, found in review.)
    const whole=(d: Finding)=>{ const {message,...rest}=d; return JSON.stringify(rest); };
    const otherWhole=new Set(theirs[kind].map(whole));
    for(const d of ours[kind]) if(d.severity!=='unknown' && (!low || !other.has(keyOf(d)) || !otherWhole.has(whole(d)))) mark(d.path ?? d.box ?? 'document',d.box ?? null,`a finding (${d.code})`);
    if(low) for(const d of theirs[kind]) if(!mine.has(keyOf(d))) mark(d.path ?? d.box ?? 'document',d.box ?? null,`a finding (${d.code})`);
  }
  for(const key of ['transitionSizes','pageScroll']) if(!low || !same(report[key] ?? null,low[key] ?? null)) if(report[key] || low?.[key]) mark('document',null,key);
}
function intrinsicChecked(root: Box,options: any,profile: { name: string; inlineSize: number; blockSize: number; $customScrollbar?: boolean } | undefined,budget: { remaining: number; },inputDiagnostics: Finding[]) {
  const report: Report=analyzeBoxTree(structuredClone(root),options,profile,budget,[],inputDiagnostics);
  // $textFontsOnly marks a styling pass: its callers (adapter-core, critical.ts) read only each text's computed font,
  // which the analysis below does not change. Its geometry is not checked at the texts' corners, which took most of a
  // composed component's time (each pass re-laid the page out once per corner). Not reportTextFonts itself: a report
  // asked for with it is a report like any other, and its geometry is checked.
  if(!report.$intrinsicDepends || options.$textFontsOnly) return report;
  // The same analysis at the least sizes, its own re-layouts (states, frames, slides) included, at every corner of the
  // ranges: each set of the texts it took at their least, the others at their most. A share of free space (auto grid
  // tracks, table columns, flex items) moves one item by the others' sizes in either direction, so the least of all can
  // leave a width where it was (found in review: two auto columns, 43.875px at both ends, 43.859375px in Chromium), and
  // one item's widest or narrowest is where some texts are at their least and the others at their most. Past CORNERS
  // texts every rect is Unknown instead (2^n analyses).
  const CORNERS=4;
  const taken=[...new Set(report.$intrinsicTaken ?? [])].filter(key=>Object.hasOwn(options.boxes ?? {},key as any));
  const lowerOnly=(keys: unknown[] | null)=>Object.fromEntries(Object.entries(options.boxes ?? {}).map(([k,c])=>[k,!keys || keys.includes(k) ? lowered(c) : c]));
  const corners=taken.length>1 && taken.length<=CORNERS ? Array.from({length:2**taken.length-1},(_,i)=>taken.filter((_,k)=>(i+1)&(1<<k))) : [null];
  const unsure=new Map(); // path -> {box, what, row}
  const mark=(path: string,box: string | null,what: string,row?: SizeRow)=>{ if(!unsure.has(path)) unsure.set(path,{box,what:new Set(),row}); unsure.get(path).what.add(what); };
  if(taken.length>CORNERS) for(const row of report.sizes) if(row.rect) mark(row.path,row.box,`its box (more than ${CORNERS} texts' ranges, not laid out at every corner)`,row);
  const widths=new Map(); // path -> its content width at each corner
  for(const keys of corners) {
    let low=null;
    try { low=analyzeBoxTree(structuredClone(root),{...options,boxes:lowerOnly(keys)},profile,{remaining:Math.max(0,budget.remaining)},[],inputDiagnostics); } catch { low=null; }
    compared(report,low,mark,widths,keys);
  }
  // Between the corners: each box's width and its own text's line count are monotone in each text's size (a track, a
  // share, a clamp: up with some, down with others), so they are the same inside the ranges when they are the same at
  // every corner. A size or place made of several boxes is not: a row as tall as its tallest item (each item stretched
  // to it), a box below two that step in opposite directions, a column after two that move in opposite directions can
  // step inside and come back at the corners; and a container's size moves its content anywhere in it (align-content:
  // end moves the rows above, found in review), and its ancestors' content. So a box whose block place or size differs,
  // or whose width differs across a width where its text's line count steps, makes every box's block geometry Unknown;
  // one whose width differs otherwise, every box in its container (its siblings' and its own subtree; a box that moves
  // a box in another container differs itself, as the cell holding it does), but not its ancestors, whose widths come
  // from their own containers or grow with every intrinsic size.
  const value=(t: string)=>(([n,d='1'])=>Number(n)/Number(d))(String(t).split('/'));
  const num=(e: any)=>e && String(e.coefficient)==='0' ? value(e.constant) : null;
  // A contract's line-count steps: those before one line (both ends), and where it takes one line (each end's own).
  const profiles=(contract: any)=>[contract,contract?.edgeContract].flatMap(c=>[Array.isArray(c?.intrinsicBlockSize) ? c.intrinsicBlockSize : null,c?.textMetrics?.profile ?? null].filter(Boolean)).map(list=>list.map((entry: { atLeastInlineSize: number; blockSize?: number | null; lines?: number | null })=>entry.atLeastInlineSize));
  // Whether a step of the box's line count lies between its content widths at the corners, at some viewport width of
  // each of its ranges (a width c + k·vw at each corner). The step to one line is the text's own max-content width,
  // which moves with it: a box at least that wide at every corner (its own end's) is on one line inside too.
  const stepsInside=(path: string)=>{
    const selector=report.$contractOf?.[path];
    if(!selector) return false;
    const [key,run]=selector.split(/ text (?=\d+$)/), contract=run===undefined ? options.boxes?.[key] : options.boxes?.[key]?.textRuns?.[Number(run)];
    if(contract===undefined) return true;
    const high=profiles(contract),low=profiles(lowered(contract));
    if(!high.length) return false;
    const inner=[...high,...low].flatMap(list=>list.slice(1,-1)),oneHigh=Math.max(...high.map(list=>list.at(-1))),oneLow=Math.max(...low.map(list=>list.at(-1)));
    const corners=widths.get(path) ?? [];
    return report.sizes.filter((row: SizeRow)=>row.path===path && row.rect && row.contentInlineSize).some((row: SizeRow)=>{
      const range=JSON.stringify(row.range), same=corners.filter((c: { range: string; width: SerializedExpression; keys: string[] | null })=>c.range===range);
      const all=[{width:row.contentInlineSize,keys:[]},...(same.length ? same : corners)].map(e=>({c:value(e.width.constant),k:value(e.width.coefficient),one:!e.keys || e.keys.includes(key) ? oneLow : oneHigh}));
      const [vmin,vmax]=[row.range?.min ?? 0,row.range?.max ?? 0];
      if(all.some(e=>!Number.isFinite(e.c) || !Number.isFinite(e.k))) return true;
      const oneLine=all.every(e=>Math.min(e.c+e.k*vmin,e.c+e.k*vmax)>=e.one);
      const at=oneLine ? inner : [...inner,oneHigh,oneLow];
      const k=all[0].k, a=Math.min(...all.map(e=>e.c)), b=Math.max(...all.map(e=>e.c));
      if(all.some(e=>e.k!==k)) { const ends=all.flatMap(e=>[e.c+e.k*vmin,e.c+e.k*vmax]); return at.some(t=>t>Math.min(...ends) && t<=Math.max(...ends)); }
      // a + k·v < t <= b + k·v for some v in [vmin, vmax]
      return at.some(t=>k===0 ? t>a && t<=b : (([lo,hi])=>lo<=vmax && hi>=vmin)(k>0 ? [(t-b)/k,(t-a)/k] : [(t-a)/k,(t-b)/k]));
    });
  };
  // A wrapping flex container whose items took a ranged size (engine: $intrinsicWrapped): an item that moves to the
  // next line at some size inside the ranges moves the others both ways (found in review: an item clamped at 30.125px
  // wide here, 30px or 30.03125px in Chromium), and the container's height moves what follows. Every box is Unknown.
  const wrapped=report.$intrinsicWrapped ?? [];
  if(wrapped.length) for(const row of report.sizes) if(row.rect) mark(row.path,row.box,`its place, which depends on where a wrapping flex container (${report.sizes.find((r: SizeRow)=>r.path===wrapped[0])?.box ?? wrapped[0]}) breaks its lines inside the ranges`,row);
  const varying=report.sizes.filter((row: SizeRow)=>row.rect && unsure.has(row.path));
  const blockVarying=varying.find((row: SizeRow)=>unsure.get(row.path).what.has('its box (block)') || stepsInside(row.path));
  if(blockVarying) for(const other of report.sizes) if(other.rect && !unsure.has(other.path)) mark(other.path,other.box,`its block place, which ${blockVarying.box}'s differing height can move (a sum or a maximum of sizes can step between the corners, and alignment moves the boxes around it)`,other);
  for(const row of varying) {
    const parent=row.path.slice(0,row.path.lastIndexOf('/'));
    for(const other of report.sizes) if(other.rect && !unsure.has(other.path) && !row.path.startsWith(other.path+'/')) {
      if(other.path.startsWith(parent+'/')) mark(other.path,other.box,`its place in or beside the container of ${row.box}, whose width differs (a sum of widths can step between the corners)`,other);
    }
  }
  if(!unsure.size) return report;
  const differs=(d: Finding)=>unsure.has(d.path ?? d.box ?? 'document');
  // Whatever differs is not decided: rects and bounds dropped, findings and warnings replaced by an Unknown.
  for(const row of report.sizes) if(unsure.has(row.path)) delete row.rect;
  if(report.inlineBounds) report.inlineBounds=report.inlineBounds.filter((row: BoundsPiece)=>!unsure.has(row.path));
  report.diagnostics=report.diagnostics.filter((d: Finding)=>d.severity==='unknown' || !differs(d));
  if(report.layoutWarnings) report.layoutWarnings=report.layoutWarnings.filter((d: Finding)=>!differs(d));
  if(report.integrity?.warnings) report.integrity.warnings=report.integrity.warnings.filter((d: Finding)=>!differs(d));
  if(report.accessibility?.warnings) report.accessibility.warnings=report.accessibility.warnings.filter((d: Finding)=>!differs(d));
  if(report.accessibility?.notes) report.accessibility.notes=report.accessibility.notes.filter((d: Finding)=>!differs(d));
  if(unsure.has('document')) { delete report.transitionSizes; delete report.pageScroll; }
  for(const [path,{box,what,row}] of unsure) report.diagnostics.push({code:'U_LAYOUT_INTRINSIC',severity:'unknown',...(box ? {box} : {}),...(path!=='document' ? {path} : {}),
    message:`${box ?? 'The page'} is laid out from a text's intrinsic size that a browser may take less of (intrinsicLow), and ${[...what].join(', ')} differ${what.size>1 ? '' : 's'} at the least (a line count or a width steps inside that range)`,
    ...(row ? {range:row.range,...(row.heightRange ? {heightRange:row.heightRange,region:row.region} : {})} : {})});
  report.status=reportStatus(report.diagnostics); report.ok=report.status==='verified';
  return report;
}

// Shared with the HTML adapter; not part of the package export surface.
// experimental_rules (unstable) is taken off before the layout options are validated, and applied to the finished report.
export function analyzeInput(tree: any,options: LayoutOptions,adapterDiagnostics: Finding[]=[]): LayoutSummary {
  if(options && Object.hasOwn(options,'experimental_rules')) { const {experimental_rules,...rest}=options; const off=experimentalRules(experimental_rules); return applyExperimentalRules(analyzeCases(tree,rest,adapterDiagnostics),off); }
  return analyzeCases(tree,options,adapterDiagnostics) as any;
}
function analyzeCases(tree: any,options: any,adapterDiagnostics: Finding[]) {
  if(!options || Object.hasOwn(options,'component') || Object.hasOwn(options,'props')) throw new TypeError('Invalid CSS verifier options: use name and a finite box tree');
  const {name='Document',...configuration}=options;
  if(typeof name!=='string' || !/^[A-Za-z][A-Za-z0-9_.-]{0,127}$/.test(name)) throw new TypeError('Invalid CSS verification subject name');
  validateOptions({...configuration,name});
  const {root,diagnostics}=normalizeTree(tree,name,{lightElements:lightCustomElements(configuration.experimental_plugin)});
  const inputDiagnostics=[...diagnostics,...adapterDiagnostics],budget={remaining:2_000_000};
  const reports: Report[]=[];
  const ratios=configuration.devicePixelRatios ?? [undefined];
  // ::-webkit-scrollbar: Chromium and WebKit draw a custom scrollbar for it (always taking space), Firefox does not, so
  // each declared profile is also checked as a browser that draws it (scrollbars.ts). A case of its own, not more
  // frames in one case: the frames of one case multiply with the regions below them.
  const webkitScrollbar=configuration.scrollbars && !/^firefox/.test(typeof configuration.ua==='string' ? configuration.ua : configuration.ua?.base ?? '') && /::-webkit-scrollbar(?![-\w])/i.test(JSON.stringify([configuration,tree]));
  const profiles=configuration.scrollbars ? configuration.scrollbars.flatMap((p: { name: string; inlineSize: number; blockSize: number })=>webkitScrollbar ? [p,{...p,name:`${p.name}+webkit-scrollbar`,$customScrollbar:true}] : [p]) : undefined;
  for(const profile of profiles ?? [undefined]) for(const ratio of ratios) {
    // Contracts are attached by the engine; each case owns its tree.
    reports.push(intrinsicChecked(root,{...configuration,name,...(ratio!==undefined ? {$devicePixelRatio:ratio} : {})},profile,budget,inputDiagnostics));
    if(budget.remaining<0) break;
  }
  const report=reports[0];
  if(!configuration.scrollbars && !configuration.devicePixelRatios) return report;
  // Each device pixel ratio is a case like a scrollbar profile: rows carry it, and a finding in every case is kept per case.
  const tag=(row: any,i: number)=>({...row,...(profiles ? {scrollbarProfile:profiles[Math.floor(i/ratios.length)].name} : {}),...(configuration.devicePixelRatios ? {devicePixelRatio:ratios[i%ratios.length]} : {})});
  const mergeRows=(rows: (report: Report) => any[] | undefined)=>reports.flatMap((r,i)=>(rows(r) ?? []).map((row: any)=>tag(row,i)));
  for(const key of ['diagnostics','policies','checks','sizes','queries','subgrids','elements','hiddenBoxes','scrollbars','layoutBindings','layoutWarnings']) {
    if(!reports.some(r=>r[key])) continue;
    report[key]=mergeRows((r: Report)=>r[key]);
  }
  for (const key of ['integrity','accessibility']) {
    if (!report[key]) continue;
    report[key].warnings=mergeRows((r: Report)=>r[key]?.warnings);
    report[key].exempted=mergeRows((r: Report)=>r[key]?.exempted);
  }
  if (report.accessibility) {
    report.accessibility.notes=[...new Set(reports.flatMap(r=>r.accessibility?.notes ?? []))];
  }
  // transitionSizes (checklist F8): the same in every case (computed values, not layout).
  if(reports.some(r=>r.transitionSizes)) report.transitionSizes=reports.find(r=>r.transitionSizes)!.transitionSizes!;
  // pageScroll (checklist E1): fits or overflows in any case.
  if(reports.some(r=>r.pageScroll)) report.pageScroll={fits:reports.some(r=>r.pageScroll?.fits),overflows:reports.some(r=>r.pageScroll?.overflows),stable:reports.every(r=>r.pageScroll?.stable ?? true)};
  if(configuration.devicePixelRatios) report.scope={...report.scope,devicePixelRatios:ratios};
  if(!configuration.scrollbars) {
    report.status=reportStatus(reports.flatMap(r=>r.diagnostics));
    report.ok=report.status==='verified';
    return report;
  }
  report.scope={...report.scope,scrollbarProfiles:configuration.scrollbars};
  report.assumptions=[...report.assumptions,'Native scrollbar geometry must match one of the declared exact platform profiles; auto visibility states are conservatively combined.'];
  report.status=reportStatus(reports.flatMap(r=>r.diagnostics));
  report.ok=report.status==='verified';
  return report;
}
