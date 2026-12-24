import type {Styles} from './types.ts';
const zero={inlineSize:0,blockSize:0};
// A custom (::-webkit-scrollbar) scrollbar's thickness from the element's style ($wsb…, css.ts): Chromium and WebKit
// draw one, always taking space (also on an overlay platform), as thick as the bare pseudo-element's width (vertical
// bar) and height (horizontal bar), 0 with display: none, and the platform's own thickness without a px value
// (unknown here); not where scrollbar-width (or scrollbar-color) is set. null without one.
const thicknessOf=(value: string | undefined)=>value===undefined || value==='unknown' ? 'unknown' : parseFloat(value);
function customOf(s: Styles) {
  if (!s || s.$wsb!=='custom') return null;
  if (s['$wsb-variant']==='unknown') return {inline:'unknown',block:'unknown'};
  if (s['$wsb-display']==='none') return {inline:0,block:0};
  return {inline:thicknessOf(s['$wsb-inline']),block:thicknessOf(s['$wsb-block'])};
}
export function scrollbarFrames(style: Styles,profile: any,viewport=false): any[] {
  const gutter=style['scrollbar-gutter'],width=style['scrollbar-width'];
  if (!['auto','stable','stable both-edges','both-edges stable'].includes(gutter) || !['auto','thin','none'].includes(width)) throw new Error('Unsupported scrollbar geometry');
  if (width==='none') return [zero];
  const stable=gutter!=='auto',factor=gutter.includes('both-edges') ? 2 : 1;
  let x=style['overflow-x'],y=style['overflow-y'];
  if (viewport && x==='visible' && y==='visible' && !stable) return [zero];
  if (viewport) { if(x==='visible') x='auto';if(y==='visible') y='auto';if(x==='clip') x='hidden';if(y==='clip') y='hidden'; }
  const needs=['auto','scroll'].includes(x) || ['auto','scroll'].includes(y) || stable && y==='hidden';
  if (!needs) return [zero];
  if (!profile) throw Object.assign(new Error('Native scrollbar metrics are required; declare scrollbar profiles'),{code:'U_LAYOUT_SCROLLBAR'});
  const inlineSize=width==='thin' ? profile.thinInlineSize : profile.inlineSize;
  const blockSize=width==='thin' ? profile.thinBlockSize : profile.blockSize;
  if (inlineSize===undefined || blockSize===undefined) throw Object.assign(new Error('Thin scrollbar metrics are missing from the declared profile'),{code:'U_LAYOUT_SCROLLBAR'});
  // A browser that draws ::-webkit-scrollbar (the profile's $customScrollbar case, analyze.ts): the custom thickness
  // where the element has one (and body's for the viewport, which Chromium reads too); otherwise the profile's.
  const customs=profile.$customScrollbar && width==='auto' ? [customOf(style),viewport ? customOf(style.$wsbBody) : null].filter(Boolean) : [];
  const inlines=customs.length ? [...new Set(customs.map(c=>c!.inline))] : [inlineSize],blocks=customs.length ? [...new Set(customs.map(c=>c!.block))] : [blockSize];
  const inlineShows=y==='scroll' || y==='auto' || stable && y==='hidden',blockShows=['auto','scroll'].includes(x);
  for (const [sizes,shows,axis,property] of [[inlines,inlineShows,'vertical','width'],[blocks,blockShows,'horizontal','height']])
    if (shows && (sizes as any).includes('unknown')) throw Object.assign(new Error(`A ::-webkit-scrollbar rule applies here with no px ${property}: the ${axis} scrollbar Chromium and Safari draw for it is as thick as the platform's own, which is not known; give ::-webkit-scrollbar a ${property} in px (0 or display: none hides it)`),{code:'U_LAYOUT_SCROLLBAR'});
  const inline=y==='scroll' || stable && ['auto','hidden'].includes(y) ? inlines.map(s=>s*factor) : y==='auto' ? [0,...inlines] : [0];
  const block=x==='scroll' ? blocks : x==='auto' ? [0,...blocks] : [0];
  return [...new Map(inline.flatMap(inlineSize=>block.map(blockSize=>[`${inlineSize}/${blockSize}`,{inlineSize,blockSize}]))).values()];
}
