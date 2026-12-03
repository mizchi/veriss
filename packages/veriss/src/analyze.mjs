import {normalizeTree} from './tree.mjs';
import {analyzeBoxTree} from './layout/engine.mjs';
import {validateOptions} from './layout/input.mjs';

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
    reports.push(analyzeBoxTree(structuredClone(root),{...configuration,name,...(ratio!==undefined ? {$devicePixelRatio:ratio} : {})},profile,budget,[],inputDiagnostics));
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
