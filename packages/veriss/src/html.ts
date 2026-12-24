import {accessibilityFacts,normalizeTree,phrasingTags} from './tree.ts';
import {styleDeclarations} from './layout/style-attribute.ts';
import {restructuredDetail,paragraphContent,flowOnly} from './rules/html-structure.ts';
// The tags whose elements inside a text-bearing element are its inline content (no boxes of their own).
export {phrasingTags} from './tree.ts';
import {Parser} from 'parse5';
import {analyzeInput} from './analyze.ts';
import {reportStatus} from './layout/engine.ts';
import {analyzeInlineSVG} from './inline-svg.ts';
import {flattenShadowRoots} from './shadow-tree.ts';
import type {LayoutOptions,LayoutSummary,LayoutDiagnostic} from './layout-contracts.ts';
import type { HtmlElement, HtmlNode } from './layout/types.ts';
import type { Finding } from './layout/types.ts';
import type { Box } from './layout/types.ts';

/** One HTML fragment root and an explicit complete author stylesheet. */
export interface SVGRange {x:number; y:number; width:number; height:number}
export interface InlineSVGReport {
  status:'verified'|'violated'|'unknown';
  checked:number;
  diagnostics:(LayoutDiagnostic & {bounds?:SVGRange; actual?:SVGRange})[];
}
/** A W_HTML_RESTRUCTURED warning: where the HTML parser builds another tree than the markup writes. */
export interface HTMLRestructuring {
  code:'W_HTML_RESTRUCTURED'; severity:'warning'; box:string; path:string; tag:string; rule:'html-structure';
  kind:'fostered'|'nested-form'|'implied'|'unclosed'|'dropped'|'auto-closed'; message:string; fix:string;
  dropped?:string[]; writtenIn?:string; atRoot?:true; line?:number;
}

export {analyzeInlineSVG};

/** A deliberately small static-HTML adapter, with no DOM or browser dependency. */
// A node's text, one string per group of adjacent text nodes (comments do not separate them; elements do).
const textGroups=(node: HtmlNode)=>{ const out=[]; let open=false; for(const n of node.childNodes!){ if(n.tagName) open=false; else if(n.nodeName==='#text'){ if(open) out[out.length-1]!+=n.value!; else { out.push(n.value); open=true; } } } return out; };
// Element indices preceded by collapsible whitespace. Comments do not interrupt the text between two elements.
function spacesBefore(node: HtmlNode) {
  const indices = [];
  let index = 0, space = false;
  for (const child of node.childNodes!) {
    if (child.tagName) {
      if (index && space) indices.push(index);
      index++;
      space = false;
    } else if (child.nodeName === '#text' && child.value && !/[^\t\n\r ]/.test(child.value)) space = true;
  }
  return indices;
}
// expandedMarkup: the markup is an adapter's expansion of a component (or other markup that is not the page's DOM as
// written), whose text nodes may be split in the browser where they are not in it: no text is known to be one text node.
// checkDoctype: the HTML is the document as it is served (checklist I44). A whole document (an html root) with no
// doctype, or one other than <!doctype html>, is rendered in quirks (or limited-quirks) mode, which the analysis does not
// model: it lays the page out in standards mode. Measured in Chromium, Firefox and WebKit, also for a document written
// into an about:blank iframe (document.open/write/close): body{height:100%} over a 20px child is 20px tall with
// <!doctype html> and as tall as the viewport without one. Without the option an html root is taken as standards mode.
const quirksMode=(html: string)=>/^\s*<html[\s>]/i.test(html) ? 'no doctype' : /^\s*<!doctype\b/i.test(html) && !/^\s*<!doctype\s+html\s*>/i.test(html) ? 'a doctype other than <!doctype html>' : null;
// Findings that depend on standards-mode rendering: the layout findings, and unitless lengths (px in quirks mode). An
// undeclared image size is judged on the declarations, not the layout, and holds in quirks mode too, except a missing
// height that is a percentage (quirks mode resolves it): measured in Chromium, Firefox and WebKit with the file pending.
const quirksDependent=(d: Finding)=>d.code==='E_LAYOUT_IMAGE_SIZE_UNDECLARED' ? Boolean(d.percentHeight) : /^[EWU]_LAYOUT_/.test(d.code) || d.code==='W_CSS_UNITLESS_LENGTH';
/** checkDoctype: the HTML is the document as it is served; no doctype, or one other than <!doctype html>, is reported as
 *  E_HTML_QUIRKS_MODE (browsers render it in quirks mode, which is not modeled). Its layout findings, computed in standards
 *  mode, then move to quirksLayout, with one U_HTML_QUIRKS_LAYOUT saying how many (E_LAYOUT_IMAGE_SIZE_UNDECLARED stays
 *  unless its missing height is a percentage: percentHeight). */
export function analyzeHTML(html: string,options: LayoutOptions & {inlineSVG?:boolean|{bounds?:SVGRange};checkDoctype?:boolean}): LayoutSummary & {inlineSVG?:InlineSVGReport;quirksLayout?:LayoutSummary['diagnostics']} {
  if (options && Object.hasOwn(options,'checkDoctype')) {
    const {checkDoctype,...rest}=options;
    if (typeof checkDoctype!=='boolean') throw new TypeError('Invalid checkDoctype option');
    const report=analyzeHTML(html,rest), why=checkDoctype ? quirksMode(html) : null;
    if (!why) return report;
    // The layout findings were computed in standards mode, which the page is not rendered in: they are not reported as
    // findings (moved to quirksLayout, an Unknown says so) and the quirks-mode error keeps the report from passing.
    // Measured: an image alone in a div leaves a 4–5.6px gap below it in standards mode and none in quirks mode.
    const quirksLayout=[...report.diagnostics,...(report.layoutWarnings ?? [])].filter(d=>quirksDependent(d));
    const moved=quirksLayout.length ? [{code:'U_HTML_QUIRKS_LAYOUT',severity:'unknown',box:'html',message:`${quirksLayout.length} layout finding${quirksLayout.length===1?'':'s'} computed in standards mode ${quirksLayout.length===1?'is':'are'} not reported for a page rendered in quirks mode; ${quirksLayout.length===1?'it is':'they are'} listed in quirksLayout`}] : [];
    const diagnostics=[{code:'E_HTML_QUIRKS_MODE',severity:'error',box:'html',message:`The document has ${why}, so browsers render it in quirks mode (percentage heights resolve against the viewport, unitless lengths are px, line boxes without text have no strut), and this analysis assumes standards mode. Start the document with <!doctype html>`},...moved,...report.diagnostics.filter(d=>!quirksDependent(d))];
    const status=reportStatus(diagnostics);
    const out={...report,diagnostics,status,ok:status==='verified'};
    if (report.layoutWarnings) out.layoutWarnings=report.layoutWarnings.filter(d=>!quirksDependent(d));
    if (quirksLayout.length) out.quirksLayout=quirksLayout as any;
    return out as any;
  }
  if (options && Object.hasOwn(options,'expandedMarkup')) { const {expandedMarkup,...rest}: any=options; if (typeof expandedMarkup!=='boolean') throw new TypeError('Invalid expandedMarkup option'); return analyzeParsed(htmlBoxTree(html,{expandedMarkup}),html,rest); }
  return analyzeParsed(htmlBoxTree(html),html,options);
}
function analyzeParsed({tree,diagnostics}: { tree: Box; diagnostics: Finding[] },html: string,options: any) {
  if (options && Object.hasOwn(options,'inlineSVG')) {
    const {inlineSVG,...layout}=options;
    if (inlineSVG !== false && inlineSVG !== undefined) {
      if (inlineSVG !== true && (!inlineSVG || typeof inlineSVG !== 'object' || Array.isArray(inlineSVG) || Object.keys(inlineSVG).some(k=>k!=='bounds')))
        throw TypeError('Invalid inlineSVG contract');
      const css=[...(layout.reset ?? []).map((r: any)=>r.css),layout.css].join('\n');
      const svg=analyzeInlineSVG(html,{...(inlineSVG===true ? {} : inlineSVG),css});
      if (svg.checked && layout.ancestors?.length) {
        svg.status='unknown';
        // The HTML source alone cannot resolve inherited SVG paint, ID references or hidden ancestors.
        svg.diagnostics=[{code:'U_SVG_CONTEXT',severity:'unknown',message:'Supply the containing HTML to check SVGs in an external ancestor context.'}];
      }
      return {...analyzeInput(tree,layout,[...diagnostics,...svg.diagnostics]),inlineSVG:svg};
    }
    return analyzeInput(tree,layout,diagnostics);
  }
  return analyzeInput(tree,options,diagnostics);
}

/**
 * The HTML parser's restructurings of a document or single-root fragment (checklist F27, J1, J2) as W_HTML_RESTRUCTURED
 * warnings, without analyzing anything else. An adapter whose markup is re-serialized before the analysis (which loses
 * the source's structure) reads them from the markup as written; `line` is the element's data-veriss-src-line.
 */
export function htmlRestructurings(html: string,name: string='Page',{dom=false}: {dom?:boolean}={}): (HTMLRestructuring|{code:'E_HTML_PARAGRAPH_CONTENT';severity:'error';box:string;path:string;tag:'p';child:string;message:string;fix:string;line?:number})[] {
  const {root}=normalizeTree(htmlBoxTree(html).tree,name), out=[];
  // (An element the parser made — the empty <p> of a stray </p> — has no line: the last line before it in tree order,
  // the element whose block closed the paragraph.)
  let last;
  (function walk(box) {
    const own=Number(box.attributes?.['data-veriss-src-line']); if(Number.isSafeInteger(own)) last=own;
    // dom: the markup is built through the DOM API (an adapter's React or Vue template), where no parser restructures it:
    // a paragraph holding flow content is E_HTML_PARAGRAPH_CONTENT on that paragraph, and the empty <p> the parser
    // makes of its end tag is not reported.
    if(dom && box.paragraphFlow) out.push({...paragraphContent(box,box.paragraphFlow),...(Number.isSafeInteger(own) ? {line:own} : {})});
    if(box.restructured && !(dom && box.restructured==='implied' && box.tag==='p')) { const line=Number.isSafeInteger(own) ? own : last;
      out.push({code:'W_HTML_RESTRUCTURED',severity:'warning',box:box.label,path:box.path,tag:box.tag,rule:'html-structure',...restructuredDetail(box),...(box.restructured==='dropped' && ['body','html'].includes(box.tag) ? {atRoot:true} : {}),...(Number.isSafeInteger(line) ? {line} : {})}); }
    for(const child of box.children ?? []) walk(child);
  })(root);
  return out;
}

/** The box tree of a single-root HTML fragment (or a body root), and its adapter diagnostics. */
const presentationalTargets: Record<string, any>={
  width:new Set(['img','video','canvas','iframe','embed','object','input','table','td','th','col','colgroup','hr','source','svg','image','pre','applet','marquee']),
  height:new Set(['img','video','canvas','iframe','embed','object','input','table','td','th','tr','source','svg','image','applet','marquee']),
  bgcolor:new Set(['body','table','thead','tbody','tfoot','tr','td','th','marquee']),
  border:new Set(['img','object','table','input','embed','iframe']),
  // A text field's or select's width in characters, a rule's thickness, a font's size (HTML §15.3, §15.5).
  size:new Set(['input','select','hr','font','basefont']),
  color:new Set(['font','basefont','hr']),
  align:new Set(['caption','col','colgroup','div','h1','h2','h3','h4','h5','h6','hr','img','input','legend','object','embed','iframe','p','table','thead','tbody','tfoot','tr','td','th','applet','marquee']),
};
// The HTML attributes outside the modeled ones (the list below) that render on some element: presentational hints
// (HTML §15), the form controls' sizes and ranges, editing and shadow trees. Where one maps, it needs an adapter
// (Unknown). A name that is none of these and not modeled (a framework prop leaked to the DOM: placement, variant)
// renders nothing; CSS attribute selectors still see it (the box keeps its attributes).
const renderingAttributes=new Set([...Object.keys(presentationalTargets),'background','text','link','vlink','alink','cellpadding','cellspacing','frame','rules','valign','char','charoff','nowrap','hspace','vspace','noshade','clear','face','compact','frameborder','scrolling','marginwidth','marginheight','topmargin','leftmargin','rightmargin','bottommargin','cols','rows','wrap','span','start','reversed','multiple','min','max','low','high','optimum','step','open','contenteditable','is','slot','shadowrootmode','spellcheck','dirname']);
const presentationalInert=(tag: string,name: string)=>Object.hasOwn(presentationalTargets,name) && !presentationalTargets[name].has(tag);
const voidTags=new Set(['area','base','br','col','embed','hr','img','input','link','meta','source','track','wbr']);
// The start and end tags in the order the tree builder received them. The tree builder drives the tokenizer's states,
// so raw text (script, style, textarea) and foreign content are tokenized as a browser tokenizes them: a tag in the list
// is a tag the author wrote. Each start tag's offset matches its element's sourceCodeLocation.
class RecordingParser extends (Parser as any) {
  onStartTag(token: any) { (this as any).tags?.push({start:true,name:token.tagName,at:token.location?.startOffset,self:token.selfClosing}); super.onStartTag(token); }
  onEndTag(token: any) { (this as any).tags?.push({start:false,name:token.tagName}); super.onEndTag(token); }
}
/** A start tag as written, with the element written around it. */
interface WrittenTag {start: boolean; name: string; at?: number; self?: boolean; parent: WrittenTag | undefined; closed: boolean}
const parse=(html: string,options: any,tags: { start: boolean; name: string; at?: number; self?: boolean; }[])=>{ const parser: any=new (RecordingParser as any)(options); parser.tags=tags; parser.tokenizer.write(html,true); return parser.document; };
const parseFragment=(html: string,options: any,tags: { start: boolean; name: string; at?: number; self?: boolean; }[])=>{ const parser: any=RecordingParser.getFragmentParser(null,options); parser.tags=tags; parser.tokenizer.write(html,true); return parser.getFragment(); };
// Table parts: outside a table (and a template) the parser ignores their start tags (HTML §13.2.6.4.7 "in body").
const tableParts=new Set(['caption','col','colgroup','tbody','td','tfoot','th','thead','tr']);
// Elements whose end tag may be omitted because a following start tag closes them: written around such a start tag
// (an li inside an li), they are closed by it and what was written inside becomes their next sibling. (p is reported
// through the empty p its stray end tag leaves.)
const autoClosing=new Set(['li','dt','dd','option','optgroup','td','th','tr','tbody','thead','tfoot','caption','colgroup','rb','rt','rtc','rp']);
// A style attribute on a shape inside an inline svg: {fill?, stroke?} when it only sets fill, stroke and properties
// that change neither the color nor whether the shape is drawn; 'dynamic' otherwise (opacity, display, visibility,
// color, an animation, a var() or a CSS-wide keyword in fill or stroke).
const paintNeutral=new Set(['stroke-width','stroke-linecap','stroke-linejoin','stroke-miterlimit','stroke-dasharray','stroke-dashoffset','fill-rule','clip-rule','vector-effect','shape-rendering','transform','transform-origin','transform-box','cursor','pointer-events']);
function shapeStyle(shape: HtmlNode) {
  const attr=shape.attrs!.find((a: { name: string; value: string })=>a.name==='style');
  if(!attr) return undefined;
  const list=styleDeclarations(attr.value);
  if(list.unknown) return 'dynamic';
  const paint: Record<string, any>={};
  for(const d of list.declarations) {
    if(['fill','stroke'].includes(d.property)) { const v=d.value.toLowerCase(); if(/var\(|^(?:inherit|initial|unset|revert|revert-layer)$/.test(v)) return 'dynamic'; paint[d.property]=v; }
    else if(!paintNeutral.has(d.property)) return 'dynamic';
  }
  return paint;
}
// The DOM facts of an element's attributes. In markup every attribute value is static text, so a style attribute that
// reads "dynamic" is not the box tree's marker for a value only known at run time: it is the declaration list
// "dynamic;" (one that is not a declaration, which the browser drops).
const staticFacts=(tag: string,attrs: { [k: string]: string; })=>{ const facts=accessibilityFacts(tag,attrs); if(facts.inlineStyle==='dynamic') facts.inlineStyle='dynamic;'; return facts; };
// The runs of an element (see runs below). Past the box tree's 4096 runs (white space between many elements), the
// runs without white space, as before they kept it, and a final 'dynamic' (the rendered text is then not known exactly).
// Runs are not the DOM's text nodes: adjacent text nodes (split by comments) are merged into one string, so nothing
// about the text nodes themselves (how many there are, a single text node) may be derived from runs; read childNodes.
function htmlRuns(node: HtmlNode) {
  // White space is kept in an element with text of its own and in a phrasing element (which may be inline content
  // of a text leaf, where the white space between its elements is a space of the text).
  const own=node.childNodes!.some((n: HtmlNode)=>n.nodeName==='#text' && /[^\t\n\r ]/.test(n.value!)) || phrasingTags.has(node.tagName!);
  const runs=[]; let i=0;
  for(const n of node.childNodes!) {
    // (Two elements with no text between them get an empty string between their indices: no white space there, as
    // opposed to runs that do not record white space.)
    if(n.tagName) { if(own && typeof runs.at(-1)==='number') runs.push(''); runs.push(i++); continue; }
    if(n.nodeName!=='#text' || !n.value || !(own || /[^\t\n\r ]/.test(n.value))) continue;
    const text=n.value.replace(/[\t\n\r ]+/g,' ');
    if(typeof runs.at(-1)==='string') runs[runs.length-1]=(runs.at(-1)+text).replace(/ {2,}/g,' '); else runs.push(text);
  }
  if(runs.length<=4096) return runs;
  i=0;
  const bare=node.childNodes!.flatMap((n: any)=>n.tagName ? [i++] : n.nodeName==='#text' && /[^\t\n\r ]/.test(n.value) ? [n.value.replace(/[\t\n\r ]+/g,' ').replace(/^ | $/g,'')] : []);
  return bare.length<4096 ? [...bare,'dynamic'] : bare;
}
export function htmlBoxTree(html: string,{expandedMarkup=false}: { expandedMarkup?: boolean | undefined }={}): any {
  if(typeof html!=='string' || html.length>1_000_000) throw new TypeError('Invalid HTML input');
  const diagnostics: Finding[]=[], tags: { start: boolean; name: string; at?: number; self?: boolean }[]=[];
  const unknown=(message: string)=>diagnostics.push({code:'U_LAYOUT_HTML',severity:'unknown',message});
  // A body element as the root: parse as a document and check from body (its attributes, such as aria-hidden, count).
  // An html element as the root (a whole document): its font-size is what rem resolves against. The head
  // (with no boxes) is dropped.
  const asHtml=/^\s*(?:<!doctype html>\s*)?<html[\s>]/i.test(html);
  const asBody=asHtml || /^\s*<body[\s>]/i.test(html);
  const documentNode=asBody ? parse(asHtml ? (/^\s*<!doctype/i.test(html) ? html.trim() : `<!doctype html>${html.trim()}`) : `<!doctype html><html><head></head>${html.trim()}</html>`,{sourceCodeLocationInfo:true,onParseError:(error: any)=>unknown(`HTML parse recovery: ${error.code}`)},tags).childNodes.find((n: HtmlNode)=>n.tagName==='html') : null;
  if(asHtml) {
    if(documentNode.childNodes.some((n: HtmlNode)=>n.tagName==='head' && n.childNodes!.some((c: HtmlNode)=>c.tagName && !['meta','title'].includes(c.tagName)))) unknown('A head with elements other than meta and title is not modeled (pass styles as the css option)');
    // The viewport meta tag (zoom restrictions: the meta-viewport rule) is kept as a fact of the html root.
    const meta=documentNode.childNodes.find((n: HtmlNode)=>n.tagName==='head')?.childNodes.find((c: HtmlNode)=>c.tagName==='meta' && c.attrs!.some((a: { name: string; value: string })=>a.name==='name' && a.value.trim().toLowerCase()==='viewport'));
    var metaViewport=meta?.attrs.find((a: { name: string; value: string })=>a.name==='content')?.value;
    // The content-language pragma (<meta http-equiv="content-language">, in head or body): the document's language where
    // <html> has no lang. Measured in Chromium (it puts text-autospace in its Chinese mode): the last one wins; a value
    // that is not one language tag (a list, spaces) is not modeled, so the language is taken as not known.
    const pragmas=[]; (function find(n){ if(n.tagName==='meta' && n.attrs.some((a: { name: string; value: string })=>a.name==='http-equiv' && a.value.trim().toLowerCase()==='content-language')) { const c=n.attrs.find((a: { name: string; value: string })=>a.name==='content'); if(c) pragmas.push(c.value); } for(const c of n.childNodes ?? []) find(c); })(documentNode);
    var pragmaLang=!pragmas.length ? undefined : pragmas.every(v=>/^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$/.test(v)) ? pragmas.at(-1) : '<dynamic>';
    documentNode.childNodes=documentNode.childNodes.filter((n: HtmlNode)=>n.tagName!=='head');
  }
  const fragment=asHtml ? documentNode : asBody ? documentNode.childNodes.find((n: HtmlNode)=>n.tagName==='body') : parseFragment(html,{sourceCodeLocationInfo:true,onParseError:(error: any)=>unknown(`HTML parse recovery: ${error.code}`)},tags);
  const roots=asBody ? [fragment] : fragment.childNodes.filter((node: HtmlNode)=>node.tagName);
  // Checklist F27 (moves the parser makes): an element written inside a <table> outside its cells is moved before the
  // table (foster parenting), and a <form> start tag inside a form is dropped. Found from the source offsets.
  {
    const source=asBody ? (asHtml ? (/^\s*<!doctype/i.test(html) ? html.trim() : `<!doctype html>${html.trim()}`) : `<!doctype html><html><head></head>${html.trim()}</html>`) : html;
    // (Within the same bounds as the conversion below — 64 levels, 2048 elements — beyond which the input is refused anyway.)
    const all=[]; let bounded=true;
    (function collect(n: any,ancestors: HtmlNode[]){ if(!bounded) return; if(ancestors.length>64 || all.length>2048) { bounded=false; return; } if(n.tagName) all.push({n,ancestors}); for(const c of n.childNodes??[]) collect(c,n.tagName ? [...ancestors,n] : ancestors); })(fragment,[]);
    if(!bounded) all.length=0;
    const tables=all.filter((x)=>x.n.tagName==='table' && x.n.sourceCodeLocation);
    for(const x of all) { const at=x.n.sourceCodeLocation?.startOffset; if(at===undefined) continue;
      const t=tables.find((t)=>t.n!==x.n && at>t.n.sourceCodeLocation.startOffset && at<(t.n.sourceCodeLocation.endOffset ?? Infinity) && !x.ancestors.includes(t.n));
      if(t) x.n.fostered=true; }
    const formStarts=new Set(all.filter((x)=>x.n.tagName==='form' && x.n.sourceCodeLocation).map((x)=>x.n.sourceCodeLocation.startOffset));
    for(const m of source.matchAll(/<form[\s>]/gi)) if(!formStarts.has(m.index)) { const outer=all.filter((x)=>x.n.tagName==='form' && x.n.sourceCodeLocation && x.n.sourceCodeLocation.startOffset<m.index && m.index<(x.n.sourceCodeLocation.endOffset ?? Infinity)).at(-1); if(outer) outer.n.nestedForm=true; }
    // Checklist J1, J2: the tree the source writes (each start tag inside the last one not yet closed by an end tag the
    // author wrote) against the tree the parser built. A table part with no element was dropped; an element outside the
    // optional-end-tag element it was written in (whose own end tag comes after it in the source) was closed out of it.
    // Inside a template or foreign content (svg, math) the parser's rules differ: not compared.
    const byOffset=new Map(all.filter((x)=>x.n.sourceCodeLocation).map((x)=>[x.n.sourceCodeLocation.startOffset,x]));
    const written: WrittenTag[]=[], open: WrittenTag[]=[];
    for(const t of tags) {
      if(t.start) { const e: WrittenTag={...t,parent:open.at(-1),closed:false}; written.push(e); if(!voidTags.has(t.name) && !t.self) open.push(e); }
      else { const i=open.findLastIndex(e=>e.name===t.name); if(i>=0) { open[i].closed=true; open.length=i; } }
    }
    const foreign=(e: WrittenTag)=>{ for(let p=e.parent; p; p=p.parent) if(['template','svg','math'].includes(p.name)) return true; return false; };
    for(const e of written) {
      if(e.at===undefined || foreign(e)) continue;
      const x=byOffset.get(e.at);
      if(!x) {
        if(!tableParts.has(e.name)) continue;
        let p=e.parent; while(p && !byOffset.has(p.at)) p=p.parent;
        const host=p && byOffset.get(p.at)?.n;
        if(host && !(host.droppedTags ??= []).includes(e.name)) host.droppedTags.push(e.name);
        continue;
      }
      const p=e.parent, host=p && byOffset.get(p.at)?.n;
      // J7: flow content written in a <p> (the parser closes the paragraph; a DOM-built tree keeps it inside).
      if(host && p.name==='p' && flowOnly.has(e.name)) host.paragraphFlow ??= e.name;
      if(host && p.closed && autoClosing.has(p.name) && !x.n.fostered && !x.ancestors.includes(host)) x.n.writtenIn=p.name;
    }
  }
  if(roots.length!==1 || !asBody && fragment.childNodes.some((n: HtmlNode)=>n.nodeName==='#text' && n.value!.trim())) throw new TypeError('Static HTML adapter requires a single root element');
  // #48: declarative shadow roots, as the flat tree (shadow-tree.ts); their stylesheets go with the tree.
  const shadow=flattenShadowRoots(roots[0]);
  let count=0;
  function convert(node: HtmlElement,depth=0): Record<string, any> {
    if(++count>2048 || depth>64) throw new TypeError('HTML box tree limit exceeded');
    const attrs=Object.fromEntries(node.attrs.map((a: { name: string; value: string })=>[a.name,a.value]));
    for(const attr of node.attrs) {
      // A template's shadow root attributes: an attached one is the host's shadow root (shadow-tree.ts); one the parser
      // did not attach is a plain template, which renders nothing.
      if(node.tagName==='template' && /^shadowroot(?:mode|delegatesfocus|clonable|serializable)$/.test(attr.name)) continue;
      // A slotted element's slot attribute named the slot it is in (shadow-tree.ts).
      if(attr.name==='slot' && node.$slotIndex!==undefined) continue;
      // An img's or source's size and selection attributes are modeled (width/height hints and aspect-ratio).
      if(['details','dialog'].includes(node.tagName) && attr.name==='open') continue;
      if(node.tagName==='svg' && !attr.namespace && /^(?:width|height|viewbox|xmlns|version|fill|stroke|stroke-width|stroke-linecap|stroke-linejoin|stroke-miterlimit|stroke-dasharray|fill-rule|clip-rule|fill-opacity|stroke-opacity|opacity|preserveaspectratio|focusable)$/i.test(attr.name)) continue;
      if(node.tagName==='svg' && attr.namespace==='http://www.w3.org/2000/xmlns/') continue;
      if(!attr.namespace && ((['img','source'].includes(node.tagName) && /^(?:width|height|srcset|sizes|media|loading|decoding)$/.test(attr.name)) || (node.tagName==='video' && /^(?:width|height|preload)$/.test(attr.name)) || (node.tagName==='iframe' && /^(?:width|height)$/.test(attr.name)))) continue;
      // An iframe's legacy frame attributes (HTML rendering §15.4.4): frameborder is a presentational hint on its border
      // (recorded in the box tree, read by computeStyle); scrolling, marginwidth and marginheight act on the frame's own
      // document only and change nothing on this page. On any other element (frame / frameset are not modeled) they do
      // nothing at all.
      if(!attr.namespace && /^(?:frameborder|scrolling|marginwidth|marginheight)$/.test(attr.name)) { if(node.tagName!=='iframe') (node.inertAttributes ??= []).push(attr.name); continue; }
      // A canvas's width / height set its bitmap (and an intrinsic size the layout uses only where CSS leaves it auto,
      // which the engine does not admit): recorded in the box tree as canvasSize (F71).
      if(!attr.namespace && node.tagName==='canvas' && /^(?:width|height)$/.test(attr.name)) continue;
      // Checklist F28: a presentational attribute on an element it does not map to (HTML rendering §15) does nothing:
      // width/height on a div, bgcolor on a span… Recorded for a warning instead of Unknown.
      if(!attr.namespace && presentationalInert(node.tagName,attr.name)) { (node.inertAttributes ??= []).push(attr.name); continue; }
      // F64: names that are DOM properties, not HTML attributes (indeterminate; value on a textarea or select; React's
      // defaultValue / defaultChecked) do nothing in markup (measured in Chromium, Firefox and WebKit). Recorded for a warning.
      if(!attr.namespace && (['indeterminate','defaultvalue','defaultchecked'].includes(attr.name) || (attr.name==='value' && ['textarea','select'].includes(node.tagName)))) { (node.notAttributes ??= []).push(attr.name); continue; }
      // F65: disabled, checked and selected only work on the elements that take them (measured in Chromium, Firefox and
      // WebKit: an a or div with disabled stays focusable and is not :disabled; checked on a text field is not :checked).
      if(!attr.namespace && attr.name==='disabled' && !['button','input','select','textarea','optgroup','option','fieldset','link','style'].includes(node.tagName)) (node.notAttributes ??= []).push('disabled');
      if(!attr.namespace && attr.name==='checked' && !(node.tagName==='input' && ['checkbox','radio'].includes(String(attrs.type ?? '').trim().toLowerCase()))) (node.notAttributes ??= []).push('checked');
      if(!attr.namespace && attr.name==='selected' && node.tagName!=='option') { (node.notAttributes ??= []).push('selected'); continue; }
      // F67: placeholder shows only in a text-like field or textarea (not a select, checkbox, date or range), and maxlength
      // limits only text fields (a number input takes any length) — measured in Chromium, Firefox and WebKit. maxlength has
      // no rendering of its own.
      const textType = /^(?:|text|search|url|tel|email|password)$/.test(String(attrs.type ?? '').trim().toLowerCase());
      if(!attr.namespace && attr.name==='placeholder' && !(node.tagName==='textarea' || (node.tagName==='input' && (textType || String(attrs.type ?? '').trim().toLowerCase()==='number')))) { (node.notAttributes ??= []).push('placeholder'); continue; }
      if(!attr.namespace && attr.name==='maxlength') { if(!(node.tagName==='textarea' || (node.tagName==='input' && textType))) (node.notAttributes ??= []).push('maxlength'); continue; }
      // F66: readonly only stops editing text (a textarea or a text-like input); a checkbox, radio or select still changes
      // (measured in Chromium, Firefox and WebKit).
      if(!attr.namespace && attr.name==='readonly' && !(node.tagName==='textarea' || (node.tagName==='input' && /^(?:|text|search|url|tel|email|password|number|date|month|week|time|datetime-local)$/.test(String(attrs.type ?? '').trim().toLowerCase())))) (node.notAttributes ??= []).push('readonly');
      if(attr.namespace || !/^(?:list|class|id|style|dir|target|title|role|lang|tabindex|href|disabled|alt|src|type|for|name|value|placeholder|required|readonly|checked|autocomplete|headers|scope|controls|autoplay|muted|loop|playsinline|poster|kind|srclang|label|accesskey|ismap|colspan|rowspan|hidden|inert|autofocus|popover|popovertarget|popovertargetaction|aria-[\w-]+|data-[\w-]+)$/.test(attr.name) && renderingAttributes.has(attr.name)) (node.adapterUnknowns ??= []).push({code:'U_LAYOUT_HTML',message:`HTML rendering attribute needs an adapter: ${attr.name}`});
    }
    // #48: serialized HTML drops a shadow root's content, so a layer inside one (a page-covering ad, say) would go unseen.
    // A serializer that leaves out what an element renders marks it with data-veriss-omitted; the HTML alone cannot tell.
    if(Object.hasOwn(attrs,'data-veriss-omitted')) {
      const omitted=String(attrs['data-veriss-omitted']).trim().toLowerCase();
      (node.adapterUnknowns ??= []).push({code:'U_LAYOUT_HTML',message:omitted==='shadow-root' ? 'The serializer omitted this element\'s shadow root: what it renders is not modeled' : `The serializer omitted something this element renders: ${omitted || '(no value)'}`});
    }
    // An inline svg is one replaced box: its content is SVG, not CSS boxes, so its children are not converted.
    const inlineSvg=node.tagName==='svg' && node.namespaceURI==='http://www.w3.org/2000/svg';
    // (On the element: Unknown where the layout reaches it.)
    if(node.namespaceURI!=='http://www.w3.org/1999/xhtml' && !inlineSvg) (node.adapterUnknowns ??= []).push({code:'U_LAYOUT_HTML',message:'Foreign element needs a size adapter'});
    // #129: a name the box tree cannot carry (a prefix as in Office's <o:p>, or _ and . in it). The browser keeps it as an
    // unknown element; it is not modeled here, so it gets a placeholder tag (which no type selector names) and is Unknown.
    const unmodeledName=!/^[a-z][a-z0-9-]*$/.test(node.tagName);
    if(unmodeledName) (node.adapterUnknowns ??= []).push({code:'U_LAYOUT_HTML',message:`Element name is not modeled: ${node.tagName}`});
    // Its <title> child names it (SVG accessibility API mappings), like an aria-label.
    const svgTitle=inlineSvg ? node.childNodes.find((n: HtmlNode)=>n.tagName==='title')?.childNodes!.filter((n: HtmlNode)=>n.nodeName==='#text').map((n: HtmlNode)=>n.value).join('').trim() : undefined;
    // The colors it draws with: its fill/stroke attributes and those of its shapes (one value each across the shapes,
    // 'mixed' otherwise). A shape's style attribute is read when it only sets fill, stroke and the stroke's geometry:
    // its fill and stroke beat the shape's attributes (CSS over presentation attributes). Anything else in it (opacity,
    // display, a var(), an animation) may change what is drawn, so the paint is 'dynamic'.
    const svgPaint=(()=>{
      if(!inlineSvg) return undefined;
      // Leaf shapes with their ancestor chain inside the svg (a g's attributes inherit to its shapes).
      const shapes: HtmlNode[]=[], leaves: HtmlNode[][]=[]; (function walk(n: HtmlNode,chain: HtmlNode[]){ for(const c of n.childNodes ?? []) if(c.tagName && c.tagName!=='title' && c.tagName!=='desc'){ shapes.push(c); const next=[...chain,c]; if(c.childNodes?.some((k: HtmlNode)=>k.tagName)) walk(c,next); else leaves.push(next); } })(node,[]);
      const styleOf=new Map(shapes.map(c=>[c,shapeStyle(c)]));
      const styled=(c: HtmlNode)=>styleOf.get(c)==='dynamic';
      // A shape's own fill or stroke: its style attribute's, else its attribute's.
      const shapeOwn=(c: HtmlNode,key: string)=>{ const style: any=styleOf.get(c); return style!=='dynamic' && style?.[key]!==undefined ? style[key] : c.attrs!.find((a: { name: string; value: string })=>a.name===key)?.value.trim().toLowerCase(); };
      const own=Object.fromEntries(['fill','stroke'].filter(k=>attrs[k]!==undefined).map(k=>[k,attrs[k].trim().toLowerCase()]));
      const translucent=[node,...shapes].some(c=>c.attrs!.some((a: { name: string; value: string })=>/^(?:opacity|fill-opacity|stroke-opacity)$/.test(a.name) && Number(a.value)!==1));
      const of=(key: string)=>{
        if(translucent || shapes.some(styled)) return 'dynamic';
        const values=leaves.map(chain=>[...chain].reverse().map(c=>shapeOwn(c,key)).find(v=>v!==undefined));
        if(values.every(v=>v===undefined)) return undefined;
        return new Set(values).size===1 ? values[0] : 'mixed';
      };
      // F41: every shape sets this paint itself (an attribute on it or a g around it, not inherit): an inherited CSS value
      // from the svg never reaches it. Not where a style attribute is not read.
      const setByAll=(key: string)=>leaves.length>0 && !shapes.some(styled) && leaves.every(chain=>{ const v=[...chain].reverse().map(c=>shapeOwn(c,key)).find(v=>v!==undefined); return v!==undefined && v!=='inherit'; });
      return {...own,...(of('fill')!==undefined ? {shapeFill:of('fill')} : {}),...(of('stroke')!==undefined ? {shapeStroke:of('stroke')} : {}),...(setByAll('fill') ? {fillSet:true} : {}),...(setByAll('stroke') ? {strokeSet:true} : {}),shapes:shapes.length};
    })();
    // the svg's own elements, for selector checks only (class and tag selectors on its shapes)
    // Past the bounds the box tree accepts (64 levels, 2048 elements) it is left out rather than rejecting the page.
    let svgCount=0;
    const svgTreeFull=inlineSvg ? (function tree(n,depth): any{ if(depth>64) return null; const out=[]; for(const c of n.childNodes.filter((c: HtmlNode)=>c.tagName)){ if(++svgCount>2048) return null; const a=Object.fromEntries(c.attrs!.map((x: { name: string; value: string })=>[x.name,x.value])); const children: Box[]=tree(c as HtmlElement,depth+1); if(!children) return null; out.push({tag:c.tagName,classes:(a.class ?? '').split(/\s+/).filter(Boolean),...(a.id!==undefined ? {id:a.id} : {}),attributes:a,children}); } return out; })(node,0) : undefined;
    const svgTree=svgTreeFull ?? [];
    if(inlineSvg) {
      const facts=staticFacts('svg',attrs);
      facts.svgSize={...(facts.svgSize ?? {}),paint:svgPaint};
      // :empty considers DOM elements and nonempty text (including whitespace), even in a replaced box.
      const svgHasContent=node.childNodes.some((child: HtmlNode)=>child.tagName || (child.nodeName==='#text' && child.value!.length>0));
      return {...(node.$scope ? {treeScope:node.$scope} : {}),...(node.$shadowScope ? {shadowScope:node.$shadowScope,lightElements:node.$lightElements} : {}),...(node.$slotIndex!==undefined ? {slotIndex:node.$slotIndex} : {}),tag:'svg',attributes:attrs,...(attrs.id!==undefined ? {id:attrs.id} : {}),...facts,...(svgTitle ? {named:true} : {}),
        classes:(attrs.class ?? '').split(/\s+/).filter(Boolean),text:false,runs:[],children:[],
        ...(svgHasContent ? {svgHasContent:true} : {}),...(svgTree.length ? {svgTree} : {})};
    }
    // (A table section or row the parser inserted — no start tag in the source — is marked implied: checklist F26.)
    // Checklist F27: the parser changed the structure written in the source — an element with no source location at all
    // (an empty <p> made from a stray </p>, after a block closed the open paragraph), or one whose required end tag the
    // parser supplied early (a nested <a>, a <div> inside a <button>…). Optional end tags (p, li, td, …), void and
    // foreign (SVG, MathML) elements are left alone.
    const html5=node.namespaceURI==='http://www.w3.org/1999/xhtml';
    const optionalEnd=new Set(['html','head','body','p','li','dt','dd','option','optgroup','rt','rp','tr','td','th','thead','tbody','tfoot','colgroup','caption']);
    const restructured=node.fostered ? 'fostered' : node.nestedForm ? 'nested-form' : node.writtenIn ? 'auto-closed' : node.droppedTags ? 'dropped' : !html5 || !node.sourceCodeLocation && ['tbody','tr','colgroup','html','head','body'].includes(node.tagName) ? undefined : !node.sourceCodeLocation ? 'implied' : node.sourceCodeLocation.startTag && !node.sourceCodeLocation.endTag && !optionalEnd.has(node.tagName) && !voidTags.has(node.tagName) ? 'unclosed' : undefined;
    return {...(node.$scope ? {treeScope:node.$scope} : {}),...(node.$shadowScope ? {shadowScope:node.$shadowScope,lightElements:node.$lightElements} : {}),...(node.$slotIndex!==undefined ? {slotIndex:node.$slotIndex} : {}),...(node.adapterUnknowns ? {adapterUnknowns:node.adapterUnknowns.map((u: { code: string; message: string })=>({...u}))} : {}),...(node.notAttributes ? {notAttributes:[...node.notAttributes]} : {}),...(node.inertAttributes ? {inertAttributes:[...node.inertAttributes]} : {}),...(node.droppedTags ? {droppedTags:[...node.droppedTags]} : {}),...(node.writtenIn ? {writtenIn:node.writtenIn} : {}),...(node.paragraphFlow ? {paragraphFlow:node.paragraphFlow} : {}),...(['tbody','tr','colgroup'].includes(node.tagName) && !node.sourceCodeLocation ? {implied:true} : {}),...(restructured ? {restructured} : {}),tag:unmodeledName ? 'veriss-unmodeled-element' : node.tagName,attributes:attrs,...(attrs.id!==undefined ? {id:attrs.id} : {}),...(attrs.lang!==undefined ? {lang:attrs.lang.trim()} : {}),...staticFacts(node.tagName,attrs),classes:(attrs.class ?? '').split(/\s+/).filter(Boolean),
      text:node.childNodes.some((n: HtmlNode)=>n.nodeName==='#text' && /[^\t\n\r ]/.test(n.value!)),
      // Text nodes next to each other (split by a comment, as React renders adjacent text children) are one run of text.
      ...(node.childNodes.some((n: HtmlNode)=>n.nodeName==='#text' && /[^\t\n\r ]/.test(n.value!)) ? {textContent:textGroups(node).join(' ').replace(/[\t\n\r ]+/g,' ').trim()} : {}),
      // Its text is one text node, the only child, in the page's markup as written (not an adapter's expansion): one text
      // item in Chromium. Any other text (split by a comment, an element, a framework's anchors, or of unknown origin) may
      // be several items, where Chromium may break a line next to kerned characters elsewhere than in one item (the
      // text contract's edgeContract).
      ...(!expandedMarkup && node.childNodes.length===1 && node.childNodes[0].nodeName==='#text' ? {oneTextNode:true} : {}),
      ...(node.childNodes.some((n: HtmlNode)=>n.nodeName==='#text' && n.value && !/[^\t\n\r ]/.test(n.value)) ? {whitespace:true, ...(node.tagName==='datalist' ? {} : {spacesBefore:spacesBefore(node)})} : {}),
      // DOM order of text and child elements: text strings and child indices. In an element with text of its own, a
      // string keeps the white space at its edges (collapsed to one space, as HTML collapses only [\t\n\r ]), a
      // white-space-only text between elements is ' ', and text split by comments is one string (no comment is
      // read from the runs). Elsewhere white-space-only text is left out (it renders nothing there).
      runs:htmlRuns(node),
      // Component boundaries an adapter marks (<!--isle-boundary:component Item-->, slot, children, html): content
      // rendered here comes from another component or the caller.
      ...(node.childNodes.some((n: HtmlNode)=>n.nodeName==='#comment' && /^isle-boundary:/.test(n.data)) ? {boundaries:node.childNodes.filter((n: HtmlNode)=>n.nodeName==='#comment' && /^isle-boundary:/.test(n.data)).map((n: HtmlNode)=>{ const m=/^isle-boundary:(\w+)(?: ([^\s=]+))?/.exec(n.data), roots=/ root-class=([\w.%-]+)/.exec(n.data)?.[1].split('.').filter(Boolean).map(c=>{ try { return decodeURIComponent(c); } catch { return c; } }); return {kind:m?.[1] ?? 'component',...(m?.[2] ? {name:m[2]} : {}),...(roots?.length ? {rootClasses:roots} : {})}; })} : {}),
      // A datalist's options are never laid out (it is display: none; they show in a field's popup): not converted.
      children:node.tagName==='datalist' ? [] : node.childNodes.filter((n): n is HtmlElement=>n.tagName as any).map(child=>convert(child,depth+1))};
  }
  const tree=convert(roots[0]);
  if(shadow.scopes) { tree.treeScopes=shadow.scopes; if(shadow.sheets.length) tree.shadowSheets=shadow.sheets; }
  if(asHtml && metaViewport!==undefined) tree.metaViewport=metaViewport;
  if(asHtml && pragmaLang!==undefined && tree.lang===undefined) tree.pragmaLang=pragmaLang;
  // A fragment (or a body) is the content of a document's body: the viewport scrolls past it (README, the HTML adapter).
  if(!asHtml) tree.pageContent=true;
  return {tree,diagnostics};
}
