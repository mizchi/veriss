import type {LayoutOptions,LayoutSummary,LayoutDiagnostic} from './layout-contracts.d.ts';
/** One HTML fragment root and an explicit complete author stylesheet. */
export interface SVGRange {x:number; y:number; width:number; height:number}
export interface InlineSVGReport {
  status:'verified'|'violated'|'unknown';
  checked:number;
  diagnostics:(LayoutDiagnostic & {bounds?:SVGRange; actual?:SVGRange})[];
}
/** Analyze the outer inline SVG images in closed HTML and CSS; defaults to each SVG's viewBox. */
export function analyzeInlineSVG(html:string,options?:{bounds?:SVGRange;css?:string}):InlineSVGReport;
/** checkDoctype: the HTML is the document as it is served; no doctype, or one other than <!doctype html>, is reported as
 *  E_HTML_QUIRKS_MODE (browsers render it in quirks mode, which is not modeled). Its layout findings, computed in standards
 *  mode, then move to quirksLayout, with one U_HTML_QUIRKS_LAYOUT saying how many (E_LAYOUT_IMAGE_SIZE_UNDECLARED stays
 *  unless its missing height is a percentage: percentHeight). */
export function analyzeHTML(html:string,options:LayoutOptions & {inlineSVG?:boolean|{bounds?:SVGRange};checkDoctype?:boolean}):LayoutSummary & {inlineSVG?:InlineSVGReport;quirksLayout?:LayoutSummary['diagnostics']};
/** A W_HTML_RESTRUCTURED warning: where the HTML parser builds another tree than the markup writes. */
export interface HTMLRestructuring {
  code:'W_HTML_RESTRUCTURED'; severity:'warning'; box:string; path:string; tag:string; rule:'html-structure';
  kind:'fostered'|'nested-form'|'implied'|'unclosed'|'dropped'|'auto-closed'; message:string; fix:string;
  dropped?:string[]; writtenIn?:string; atRoot?:true; line?:number;
}
/** The parser's restructurings of a document or single-root fragment, without analyzing anything else. */
/** dom: the markup is built through the DOM API (no parser restructures it): a <p> holding flow content is reported as
 *  E_HTML_PARAGRAPH_CONTENT (a spec-tier error) instead of the parser's empty <p>. */
export function htmlRestructurings(html:string,name?:string,options?:{dom?:boolean}):(HTMLRestructuring|{code:'E_HTML_PARAGRAPH_CONTENT';severity:'error';box:string;path:string;tag:'p';child:string;message:string;fix:string;line?:number})[];
