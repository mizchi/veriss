import {normalizeTree} from './tree.mjs';
import {analyzeBoxTree} from './layout/engine.mjs';
import {validateOptions} from './layout/input.mjs';

// A text contract's intrinsic sizes (minInlineSize, maxInlineSize) are the most a browser may take; where it may take
// less (intrinsicLow: a width the exact fit rule does not decide), a layout that took them (a grid track, a flex item, a
// shrink-to-fit or fit-content box, an automatic table column) is laid out again at the least, and every box whose
// block position or size differs between the two is Unknown: a line count steps inside the range (found in review:
// office's min-content column, red id in it). Inline positions differ by the range itself and are not compared.
// (At the least, a text at its own least max-content width or wider takes one line, as at the most.)
const lowered=contract=>{
  if(!contract || typeof contract!=='object') return contract;
  const {intrinsicLow,...rest}=contract, profile=rest.intrinsicBlockSize, max=intrinsicLow?.maxInlineSize;
  const upTo=(list,last)=>[...list.filter(entry=>entry.atLeastInlineSize<max),{...last,atLeastInlineSize:max}].filter((entry,i,all)=>!i || JSON.stringify({...entry,atLeastInlineSize:0})!==JSON.stringify({...all[i-1],atLeastInlineSize:0}));
  const oneLine=Array.isArray(profile) && max!==undefined ? {intrinsicBlockSize:upTo(profile,profile.at(-1)),...(rest.textMetrics?.kind==='lines' ? {textMetrics:{...rest.textMetrics,profile:upTo(rest.textMetrics.profile,rest.textMetrics.profile.at(-1))}} : {})} : null;
  return {...rest,...(intrinsicLow ? intrinsicLow : {}),...(oneLine ?? {}),...(rest.edgeContract ? {edgeContract:lowered(rest.edgeContract)} : {}),...(rest.textRuns ? {textRuns:rest.textRuns.map(lowered)} : {})};
};
function intrinsicChecked(root,options,profile,budget,inputDiagnostics) {
  const report=analyzeBoxTree(structuredClone(root),options,profile,budget,[],inputDiagnostics);
  if(!report.$intrinsicDepends) return report;
  let low=null;
  try { low=analyzeBoxTree(structuredClone(root),{...options,integrity:undefined,accessibility:undefined,boxes:Object.fromEntries(Object.entries(options.boxes ?? {}).map(([k,c])=>[k,lowered(c)]))},profile,{remaining:Math.max(0,budget.remaining)},[],[],['intrinsic-low']); } catch { low=null; }
  const blockOf=rows=>rows.map(row=>JSON.stringify([row.range,row.heightRange ?? null,row.rect ? [row.rect.blockStart,row.rect.blockSize] : null])).sort().join('|');
  const byPath=rows=>{ const m=new Map(); for(const row of rows ?? []) m.set(row.path,[...(m.get(row.path) ?? []),row]); return m; };
  const lowRows=byPath(low?.sizes);
  const changed=new Set([...byPath(report.sizes)].filter(([path,rows])=>rows.some(row=>row.rect) && (!low || blockOf(rows)!==blockOf(lowRows.get(path) ?? []))).map(([path])=>path));
  if(!changed.size) return report;
  for(const row of report.sizes) if(changed.has(row.path) && row.rect) {
    delete row.rect;
    report.diagnostics.push({code:'U_LAYOUT_INTRINSIC',severity:'unknown',box:row.box,path:row.path,message:`${row.box} is laid out at a width taken from a text's intrinsic size that a browser may take less of (intrinsicLow), and its block position or size differs at the least (a line count steps inside that range)`,range:row.range,...(row.heightRange ? {heightRange:row.heightRange,region:row.region} : {})});
  }
  report.status='unknown'; report.ok=false;
  return report;
}

// Shared with the HTML adapter; not part of the package export surface.
export function analyzeInput(tree,options,adapterDiagnostics=[]) {
  if(!options || Object.hasOwn(options,'component') || Object.hasOwn(options,'props')) throw new TypeError('Invalid CSS verifier options: use name and a finite box tree');
  const {name='Document',...configuration}=options;
  if(typeof name!=='string' || !/^[A-Za-z][A-Za-z0-9_.-]{0,127}$/.test(name)) throw new TypeError('Invalid CSS verification subject name');
  validateOptions({...configuration,name});
  const {root,diagnostics}=normalizeTree(tree,name);
  const inputDiagnostics=[...diagnostics,...adapterDiagnostics],budget={remaining:2_000_000};
  const reports=[];
  const ratios=configuration.devicePixelRatios ?? [undefined];
  // ::-webkit-scrollbar: Chromium and WebKit draw a custom scrollbar for it (always taking space), Firefox does not, so
  // each declared profile is also checked as a browser that draws it (scrollbars.mjs). A case of its own, not more
  // frames in one case: the frames of one case multiply with the regions below them.
  const webkitScrollbar=configuration.scrollbars && !/^firefox/.test(typeof configuration.ua==='string' ? configuration.ua : configuration.ua?.base ?? '') && /::-webkit-scrollbar(?![-\w])/i.test(JSON.stringify([configuration,tree]));
  const profiles=configuration.scrollbars ? configuration.scrollbars.flatMap(p=>webkitScrollbar ? [p,{...p,name:`${p.name}+webkit-scrollbar`,$customScrollbar:true}] : [p]) : undefined;
  for(const profile of profiles ?? [undefined]) for(const ratio of ratios) {
    // Contracts are attached by the engine; each case owns its tree.
    reports.push(intrinsicChecked(root,{...configuration,name,...(ratio!==undefined ? {$devicePixelRatio:ratio} : {})},profile,budget,inputDiagnostics));
    if(budget.remaining<0) break;
  }
  const report=reports[0];
  if(!configuration.scrollbars && !configuration.devicePixelRatios) return report;
  // Each device pixel ratio is a case like a scrollbar profile: rows carry it, and a finding in every case is kept per case.
  const tag=(row,i)=>({...row,...(profiles ? {scrollbarProfile:profiles[Math.floor(i/ratios.length)].name} : {}),...(configuration.devicePixelRatios ? {devicePixelRatio:ratios[i%ratios.length]} : {})});
  for(const key of ['diagnostics','policies','checks','sizes','queries','subgrids','elements','hiddenBoxes','scrollbars','layoutBindings']) {
    if(!reports.some(r=>r[key])) continue;
    report[key]=reports.flatMap((r,i)=>(r[key] ?? []).map(row=>tag(row,i)));
  }
  // transitionSizes (checklist F8): the same in every case (computed values, not layout).
  if(reports.some(r=>r.transitionSizes)) report.transitionSizes=reports.find(r=>r.transitionSizes).transitionSizes;
  // pageScroll (checklist E1): fits or overflows in any case.
  if(reports.some(r=>r.pageScroll)) report.pageScroll={fits:reports.some(r=>r.pageScroll?.fits),overflows:reports.some(r=>r.pageScroll?.overflows),stable:reports.every(r=>r.pageScroll?.stable ?? true)};
  if(configuration.devicePixelRatios) report.scope={...report.scope,devicePixelRatios:ratios};
  if(!configuration.scrollbars) {
    report.status=reports.some(r=>r.status==='unknown') ? 'unknown' : reports.some(r=>r.status==='violated') ? 'violated' : 'verified';
    report.ok=report.status==='verified';
    return report;
  }
  report.scope={...report.scope,scrollbarProfiles:configuration.scrollbars};
  report.assumptions=[...report.assumptions,'Native scrollbar geometry must match one of the declared exact platform profiles; auto visibility states are conservatively combined.'];
  report.status=reports.some(r=>r.status==='unknown') ? 'unknown' : reports.some(r=>r.status==='violated') ? 'violated' : 'verified';
  report.ok=report.status==='verified';
  return report;
}
