import {boxTags} from './layout/input.ts';
import {placeholderTags} from './layout/placeholders.ts';
import {validateTargetMetadata} from './layout/target-metadata.ts';
import {readVerissAttribute} from './veriss-attribute.ts';
import type {Box} from './layout/types.ts';
import type { SelectorPart } from './layout/types.ts';

/**
 * DOM facts for the accessibility rules from an element's attributes
 * ({name: value}; a value of undefined means dynamic). named: a non-empty
 * aria-label, aria-labelledby or title ('dynamic' when only a dynamic value
 * names it); focusable: a link with href, an enabled button, or tabindex >= 0.
 */
export function accessibilityFacts(tag: string, attributes: { [k: string]: string; }): any {
  const has = (name: string) => Object.hasOwn(attributes, name), value = (name: string) => attributes[name];
  // aria-labelledby names through the referenced elements' text (resolved by the rules).
  const names = ['aria-label', 'title'].filter(has);
  const labelledBy = has('aria-labelledby') ? (value('aria-labelledby') === undefined ? 'dynamic' : value('aria-labelledby').trim().split(/\s+/).filter(Boolean)) : undefined;
  const named = names.some(name => value(name) !== undefined && value(name).trim()) ? true : names.some(name => value(name) === undefined) ? 'dynamic' : undefined;
  const inputType = tag === 'input' ? (has('type') ? (value('type') === undefined ? 'dynamic' : value('type').trim().toLowerCase()) : 'text') : undefined;
  let focusable: any = tag === 'a' ? has('href') : tag === 'summary' ? true : ['button', 'select', 'textarea'].includes(tag) ? !has('disabled') : tag === 'input' ? !has('disabled') && inputType !== 'hidden' : undefined;
  if (has('tabindex')) { const index = value('tabindex'); focusable = index === undefined ? 'dynamic' : /^\s*-/.test(index) ? false : /^\s*\d+\s*$/.test(index) ? true : focusable; }
  // id references (aria-labelledby, aria-describedby, aria-controls); 'dynamic' when any is dynamic.
  const referenceNames = ['aria-labelledby', 'aria-describedby', 'aria-controls'].filter(has);
  const references = referenceNames.some(name => value(name) === undefined) ? 'dynamic' : referenceNames.flatMap(name => value(name).trim().split(/\s+/).filter(Boolean));
  const tabIndex = has('tabindex') && value('tabindex') !== undefined && /^\s*-?\d+\s*$/.test(value('tabindex')) ? Number(value('tabindex')) : undefined;
  // SC 2.5.8 exceptions declared in data-veriss: an equivalent control (id), or an essential presentation (reason). A
  // dynamic data-veriss may declare either.
  const declared = has('data-veriss') && value('data-veriss') !== undefined ? readVerissAttribute(value('data-veriss')).values : {};
  const dynamicVeriss = has('data-veriss') && value('data-veriss') === undefined;
  const equivalent = dynamicVeriss ? 'dynamic' : declared.a11yEquivalent;
  const essential = dynamicVeriss ? 'dynamic' : declared.a11yEssential;
  // Image sizes (img and picture's source): the width/height attributes (non-negative integers, presentational
  // hints and the default aspect-ratio), the src, and a source's media.
  // Read by HTML's rules for parsing dimension values (leading whitespace, digits, an optional fraction, then % or
  // anything ignored): a number (CSS px), 'N%' (a percentage), 'invalid' (no size hint: auto, empty, no leading digit;
  // measured in Chromium, Firefox and WebKit), or 'dynamic' for a value bound at run time: undefined here, or named in
  // the reserved data-veriss-dynamic attribute, which the adapters write ("width height style": the attributes whose
  // value they rendered as a placeholder). A literal "dynamic" written in HTML is an invalid value like any other.
  // (A bare marker, or an empty one, binds all three.)
  const marked = has('data-veriss-dynamic') ? String(value('data-veriss-dynamic') ?? '').trim().toLowerCase() : null;
  const bound = marked === null ? [] : (marked || 'width height style').split(/\s+/);
  const dimension = (name: string) => {
    if (!has(name) && !bound.includes(name)) return undefined;
    const raw = value(name);
    if (raw === undefined || bound.includes(name)) return 'dynamic';
    const m = /^[\t\n\f\r ]*(\d+(?:\.\d+)?)(%?)/.exec(raw);
    return !m ? 'invalid' : m[2] ? `${Number(m[1])}%` : Number(m[1]);
  };
  const imageSize = ['img', 'source', 'video', 'iframe'].includes(tag) ? Object.fromEntries([['width', dimension('width')], ['height', dimension('height')], ['src', has('src') ? (value('src') ?? 'dynamic') : undefined], ['srcset', has('srcset') ? (value('srcset') ?? 'dynamic') : undefined], ['media', has('media') ? (value('media') ?? 'dynamic') : undefined], ['type', tag === 'source' && has('type') ? (value('type') ?? 'dynamic') : undefined], ['sizes', ['img', 'source'].includes(tag) && has('sizes') ? (value('sizes') ?? 'dynamic') : undefined], ['dynamicStyle', ['img', 'video'].includes(tag) && bound.includes('style') ? true : undefined], ['loading', tag === 'img' && has('loading') ? (value('loading')?.trim().toLowerCase() ?? 'dynamic') : undefined]].filter(([, v]) => v !== undefined)) : undefined;
  // An iframe's frameborder attribute (its raw value, 'dynamic' when not known; computeStyle maps it).
  const frameBorder = tag === 'iframe' && has('frameborder') ? (value('frameborder') === undefined ? 'dynamic' : value('frameborder')) : undefined;
  // Images and form fields: alt (text, '' for decorative, 'dynamic'), label[for], placeholder.
  const alt = (tag === 'img' || (tag === 'input' && value('type')?.trim().toLowerCase() === 'image')) && has('alt') ? (value('alt') === undefined ? 'dynamic' : value('alt').trim()) : undefined;
  const labelFor = tag === 'label' && has('for') ? (value('for') === undefined ? 'dynamic' : value('for').trim()) : undefined;
  const placeholder = has('placeholder') && (value('placeholder') === undefined || value('placeholder').trim()) ? true : undefined;
  // Any placeholder attribute, an empty one too (:placeholder-shown matches it: measured in Chromium, Firefox and WebKit).
  const placeholderAttr = ['input', 'textarea'].includes(tag) && has('placeholder') ? true : undefined;
  const role = has('role') ? (value('role') === undefined ? 'dynamic' : value('role').trim().toLowerCase()) : undefined;
  const inputName = tag === 'input' && has('name') ? (value('name') === undefined ? 'dynamic' : value('name')) : undefined;
  const headers = (tag === 'td' || tag === 'th') && has('headers') ? (value('headers') === undefined ? 'dynamic' : value('headers').trim().split(/\s+/).filter(Boolean)) : undefined;
  // Text values for comparisons (label-in-name, link purpose, landmark names).
  const ariaLabel = has('aria-label') ? (value('aria-label') === undefined ? 'dynamic' : value('aria-label')) : undefined;
  // target (a, form): where the navigation opens; it does not change rendering.
  // Native states that ARIA must not contradict (Chromium announces the native one).
  // disabled (for :disabled / :enabled): a form control's own attribute ('dynamic' where the adapter cannot tell).
  const disabledAttr = ['button', 'input', 'select', 'textarea', 'fieldset', 'option', 'optgroup'].includes(tag) && has('disabled') ? (value('disabled') === undefined ? 'dynamic' : true) : undefined;
  const nativeStates = Object.fromEntries([['required', ['input', 'select', 'textarea']], ['disabled', ['button', 'input', 'select', 'textarea', 'fieldset']], ['checked', ['input']], ['readonly', ['input', 'textarea']]].filter(([name, tags]) => tags.includes(tag) && has(name as string)).map(([name]) => [name, true]));
  // A button submits unless its type is button or reset (the default type is submit).
  const buttonType = tag === 'button' ? (has('type') ? (value('type') === undefined ? 'dynamic' : value('type').trim().toLowerCase()) : 'submit') : undefined;
  const target = ['a', 'form'].includes(tag) && has('target') ? (value('target') === undefined ? 'dynamic' : value('target').trim().toLowerCase()) : undefined;
  const href = tag === 'a' && has('href') ? (value('href') === undefined ? 'dynamic' : value('href')) : undefined;
  // All aria-* attributes (names checked against ARIA 1.2, values by type), the name source, and form values.
  const ariaNames = Object.keys(attributes).filter(name => name.startsWith('aria-'));
  const aria = ariaNames.length ? Object.fromEntries(ariaNames.map(name => [name, value(name) === undefined ? 'dynamic' : value(name)])) : undefined;
  const nameSource = named === true && !(has('aria-label') && value('aria-label')?.trim()) && has('title') ? 'title' : undefined;
  const formValue = tag === 'input' && has('value') ? (value('value') === undefined ? 'dynamic' : value('value')) : undefined;
  const autocomplete = has('autocomplete') ? (value('autocomplete') === undefined ? 'dynamic' : value('autocomplete')) : undefined;
  const scope = has('scope') ? (value('scope') === undefined ? 'dynamic' : value('scope')) : undefined;
  // Media: controls, autoplay, muted (boolean attributes), and a track's kind.
  const media = ['video', 'audio'].includes(tag) ? Object.fromEntries(['controls', 'autoplay', 'muted'].filter(has).map(name => [name, true])) : {};
  const trackKind = tag === 'track' ? (has('kind') ? (value('kind') === undefined ? 'dynamic' : value('kind').trim().toLowerCase()) : 'subtitles') : undefined;
  // accesskey (keyboard shortcut) and a server-side image map (img ismap).
  const accessKey = has('accesskey') ? (value('accesskey') === undefined ? 'dynamic' : value('accesskey').trim().toLowerCase() || undefined) : undefined;
  const ismap = tag === 'img' && has('ismap') ? true : undefined;
  // Table spans (HTML: a non-integer or 0 colspan/rowspan is 1).
  const span = (name: string) => ['td', 'th'].includes(tag) && has(name) ? (value(name) === undefined ? 'dynamic' : /^\s*\d+\s*$/.test(value(name)) && Number(value(name)) > 0 ? Number(value(name)) : 1) : undefined;
  const colSpan = span('colspan'), rowSpan = span('rowspan');
  // hidden (UA display: none, author CSS may override; until-found is content-visibility, not modeled) and inert.
  const hiddenAttr = has('hidden') ? (value('hidden') === undefined ? 'dynamic' : value('hidden').trim().toLowerCase() === 'until-found' ? 'until-found' : true) : undefined;
  // popover: closed in the static state, so the UA rule [popover]:not(:popover-open) { display: none } applies.
  // The style attribute: declarations attached to this element (a dynamic value is not modeled).
  const inlineStyle = has('style') ? (value('style') === undefined ? 'dynamic' : value('style')) : undefined;
  // dir: ltr or rtl sets direction (UA [dir] rules; author CSS may override); auto depends on the text.
  const dirAttr = has('dir') ? (value('dir') === undefined ? 'dynamic' : value('dir').trim().toLowerCase()) : undefined;
  const popover = has('popover') ? (value('popover') === undefined ? 'dynamic' : true) : undefined;
  const inert = has('inert') ? (value('inert') === undefined ? 'dynamic' : true) : undefined;
  const autofocus = has('autofocus') ? (value('autofocus') === undefined ? 'dynamic' : true) : undefined;
  const ariaHidden = has('aria-hidden') ? (value('aria-hidden') === undefined ? 'dynamic' : value('aria-hidden').trim() === 'true' || undefined) : undefined;
  // An inline svg is a replaced box: its width/height attributes (a number, px or %) and viewBox decide its size.
  const svgLength = (name: string) => !has(name) ? undefined : value(name) === undefined ? 'dynamic' : /^\s*\d+(?:\.\d+)?(?:px)?\s*$/.test(value(name)) ? `${parseFloat(value(name))}px` : /^\s*\d+(?:\.\d+)?%\s*$/.test(value(name)) ? value(name).trim() : 'dynamic';
  const viewBox = tag === 'svg' && (has('viewBox') || has('viewbox')) ? (() => { const v = value('viewBox') ?? value('viewbox'); const n = v?.trim().split(/[\s,]+/).map(Number); return n?.length === 4 && n.every(Number.isFinite) && n[2] > 0 && n[3] > 0 ? {width: n[2], height: n[3]} : 'dynamic'; })() : undefined;
  // A canvas's bitmap size (its width / height attributes, 300×150 by default; an invalid value is the default).
  const canvasDim = (key: string, d: number) => { if (!has(key)) return d; const v = value(key); if (v === undefined) return 'dynamic'; return /^\s*\d+\s*$/.test(v) ? Number(v) : d; };
  const canvasSize = tag === 'canvas' ? { width: canvasDim('width', 300), height: canvasDim('height', 150) } : undefined;
  const svgSize = tag === 'svg' ? Object.fromEntries([['width', svgLength('width')], ['height', svgLength('height')], ['viewBox', viewBox]].filter(([, v]) => v !== undefined)) : undefined;
  // A details element shows only its summary until it is open (the open attribute).
  const dialogOpen = tag === 'dialog' ? (has('open') ? (value('open') === undefined ? 'dynamic' : true) : false) : undefined;
  const detailsOpen = tag === 'details' ? (has('open') ? (value('open') === undefined ? 'dynamic' : true) : false) : undefined;
  return {...media, ...(detailsOpen !== undefined ? {detailsOpen} : {}), ...(dialogOpen !== undefined ? {dialogOpen} : {}), ...(svgSize ? {svgSize} : {}),...(canvasSize ? {canvasSize} : {}), ...(imageSize && Object.keys(imageSize).length ? {imageSize} : {}), ...(frameBorder !== undefined ? {frameBorder} : {}), ...(Object.keys(nativeStates).length ? {nativeStates} : {}), ...(disabledAttr !== undefined ? {disabledAttr} : {}), ...(buttonType !== undefined ? {buttonType} : {}), ...(target !== undefined ? {target} : {}), ...(hiddenAttr !== undefined ? {hiddenAttr} : {}), ...(inert !== undefined ? {inert} : {}), ...(autofocus !== undefined ? {autofocus} : {}), ...(popover !== undefined ? {popover} : {}), ...(inlineStyle !== undefined ? {inlineStyle} : {}), ...(dirAttr !== undefined ? {dirAttr} : {}), ...(colSpan !== undefined ? {colSpan} : {}), ...(rowSpan !== undefined ? {rowSpan} : {}), ...(accessKey ? {accessKey} : {}), ...(ismap ? {ismap} : {}), ...(trackKind ? {trackKind} : {}), ...(aria ? {aria} : {}), ...(nameSource ? {nameSource} : {}), ...(formValue !== undefined ? {value: formValue} : {}), ...(autocomplete !== undefined ? {autocomplete} : {}), ...(scope !== undefined ? {scope} : {}), ...(ariaLabel !== undefined ? {ariaLabel} : {}), ...(href !== undefined ? {href} : {}), ...(headers ? {headers} : {}), ...(role ? {role} : {}), ...(inputName !== undefined ? {inputName} : {}), ...(alt !== undefined ? {alt} : {}), ...(inputType ? {inputType} : {}), ...(labelFor !== undefined ? {labelFor} : {}), ...(placeholder ? {placeholder} : {}),...(placeholderAttr ? {placeholderAttr} : {}), ...(equivalent ? {equivalent} : {}), ...(essential ? {essential} : {}), ...(labelledBy === 'dynamic' || labelledBy?.length ? {labelledBy} : {}), ...(references === 'dynamic' || references.length ? {references} : {}), ...(tabIndex !== undefined ? {tabIndex} : {}), ...(named ? {named} : {}), ...(ariaHidden ? {ariaHidden} : {}), ...(focusable !== undefined ? {focusable} : {})};
}

// HTML white space is [\t\n\r ] only (a no-break or ideographic space is text): String.prototype.trim strips more.
const htmlTrim=(text: string)=>text.replace(/^[\t\n\r ]+|[\t\n\r ]+$/g,'');
export const phrasingTags: Set<string> = new Set(['a', 'span', 'strong', 'em', 'b', 'i', 'small', 'img', 'output']);
const phrasing = (box: Box) => phrasingTags.has(box.tag) && box.children.every(phrasing) && (box.inline ?? []).every(phrasing);

const fields=new Set(['oneTextNode','treeScope','shadowScope','lightElements','slotIndex','treeScopes','shadowSheets','frameBorder','adapterUnknowns','canvasSize','notAttributes','placeholderAttr','inertAttributes','restructured','droppedTags','writtenIn','paragraphFlow','implied','disabledAttr','boundaries','svgHasContent','svgTree','autofocus','metaViewport','pragmaLang','tag','id','lang','named','ariaHidden','focusable','references','labelledBy','tabIndex','equivalent','essential','alt','inputType','labelFor','placeholder','role','inputName','headers','ariaLabel','href','textContent','aria','nameSource','value','autocomplete','scope','controls','autoplay','muted','trackKind','accessKey','ismap','colSpan','rowSpan','hiddenAttr','inert','popover','inlineStyle','dirAttr','runs','target','buttonType','nativeStates','imageSize','svgSize','detailsOpen','dialogOpen','attributes','classes','children','text','whitespace','spacesBefore','path','source','owner','documentRoot','pageContent','layoutContracts','targets','targetIdentity']);
const object=(value: any)=>value!==null && typeof value==='object' && !Array.isArray(value);

/** Clone the supplied model: analysis must never attach facts to caller state. */
// lightElements: the custom elements a plugin says render their own children (experimental_plugin, unstable).
export function normalizeTree(tree: any,name: string,{lightElements=new Set()}: any={}): any {
  const seen=new Set(), paths=new Set(), diagnostics=[];
  function visit(input: any,parent: string | undefined,index: number,depth: number) {
    if(!object(input) || Object.keys(input).some(key=>!fields.has(key)) || typeof input.tag!=='string' || !/^[a-z][a-z0-9-]*$/.test(input.tag)) throw new TypeError('Invalid box tree node');
    if(seen.has(input)) throw new TypeError('Box tree must not contain cycles or shared nodes');
    if(depth>64 || seen.size>=2048) throw new TypeError('Box tree limit exceeded');
    seen.add(input);
    for(const key of ['id','lang','owner','path','equivalent','essential','alt','inputType','labelFor','role','inputName','ariaLabel','href','nameSource','value','autocomplete','scope','trackKind','accessKey','inlineStyle','dirAttr','target','buttonType']) if(input[key]!==undefined && (typeof input[key]!=='string' || input[key].length>4096)) throw new TypeError(`Invalid box ${key}`);
    for(const key of ['text','oneTextNode','whitespace','svgHasContent','documentRoot','pageContent','controls','autoplay','muted','ismap']) if(input[key]!==undefined && typeof input[key]!=='boolean') throw new TypeError(`Invalid box ${key}`);
    if(input.spacesBefore!==undefined && (!Array.isArray(input.spacesBefore) || input.spacesBefore.some((at: number,i: number)=>!Number.isSafeInteger(at) || at<=0 || at>=(input.children?.length ?? 0) || (i>0 && at<=input.spacesBefore[i-1])))) throw new TypeError('Invalid box spacesBefore');
    if(input.references!==undefined && input.references!=='dynamic' && (!Array.isArray(input.references) || input.references.some((id: string | null | undefined)=>typeof id!=='string' || !id))) throw new TypeError('Invalid box references');
    if(input.aria!==undefined && (!input.aria || typeof input.aria!=='object' || Array.isArray(input.aria) || Object.entries(input.aria).some(([k,v])=>!/^aria-[a-z]+$/.test(k) || typeof v!=='string'))) throw new TypeError('Invalid box aria');
    if(input.textContent!==undefined && (typeof input.textContent!=='string' || input.textContent.length>65536)) throw new TypeError('Invalid box textContent');
    if(input.headers!==undefined && input.headers!=='dynamic' && (!Array.isArray(input.headers) || input.headers.some((id: string | null | undefined)=>typeof id!=='string' || !id))) throw new TypeError('Invalid box headers');
    if(input.labelledBy!==undefined && input.labelledBy!=='dynamic' && (!Array.isArray(input.labelledBy) || input.labelledBy.some((id: string | null | undefined)=>typeof id!=='string' || !id))) throw new TypeError('Invalid box labelledBy');
    if(input.tabIndex!==undefined && !Number.isSafeInteger(input.tabIndex)) throw new TypeError('Invalid box tabIndex');
    if(input.hiddenAttr!==undefined && ![true,'until-found','dynamic'].includes(input.hiddenAttr)) throw new TypeError('Invalid box hiddenAttr');
    for(const key of ['inert','autofocus','popover']) if(input[key]!==undefined && ![true,'dynamic'].includes(input[key])) throw new TypeError(`Invalid box ${key}`);
    if(input.runs!==undefined && (!Array.isArray(input.runs) || input.runs.length>4096 || input.runs.some((r: any)=>!(typeof r==='string' && r.length<=65536) && !(Number.isSafeInteger(r) && r>=0)))) throw new TypeError('Invalid box runs');
    for(const key of ['colSpan','rowSpan']) if(input[key]!==undefined && input[key]!=='dynamic' && !(Number.isSafeInteger(input[key]) && input[key]>0 && input[key]<=1000)) throw new TypeError(`Invalid box ${key}`);
    for(const key of ['named','ariaHidden','focusable']) if(input[key]!==undefined && typeof input[key]!=='boolean' && input[key]!=='dynamic') throw new TypeError(`Invalid box ${key}`);
    if(input.classes!==undefined && (!Array.isArray(input.classes) || input.classes.some((c: string | null | undefined)=>typeof c!=='string' || !c || /\s/.test(c)))) throw new TypeError('Invalid box classes');
    if(input.children!==undefined && !Array.isArray(input.children)) throw new TypeError('Invalid box children');
    if(input.source!==undefined && (!object(input.source) || !Number.isSafeInteger(input.source.start) || !Number.isSafeInteger(input.source.end) || input.source.start<0 || input.source.end<input.source.start)) throw new TypeError('Invalid box source span');
    if(input.layoutContracts!==undefined && !Array.isArray(input.layoutContracts)) throw new TypeError('Invalid layout declarations');
    if(input.boundaries!==undefined && (!Array.isArray(input.boundaries) || input.boundaries.length>256 || input.boundaries.some((b: SelectorPart)=>!object(b) || !['component','slot','children','html'].includes(b.kind) || (b.name!==undefined && (typeof b.name!=='string' || b.name.length>256)) || (b.rootClasses!==undefined && (!Array.isArray(b.rootClasses) || b.rootClasses.length>64 || b.rootClasses.some((c: any)=>typeof c!=='string' || c.length>256)))))) throw new TypeError('Invalid box boundaries');
    // the elements inside an inline svg (not laid out; read by selector checks): {tag, classes, id?, attributes?, children}
    const svgTreeValid=(nodes: Box[],depth=0,count={n:0}): boolean=>Array.isArray(nodes) && depth<=64 && nodes.every(n=>object(n) && ++count.n<=2048 && typeof n.tag==='string' && Array.isArray(n.classes) && n.classes.every((c: string)=>typeof c==='string') && (n.id===undefined || typeof n.id==='string') && (n.attributes===undefined || object(n.attributes)) && svgTreeValid(n.children ?? [],depth+1,count));
    if(input.svgTree!==undefined && !svgTreeValid(input.svgTree)) throw new TypeError('Invalid svg tree');
    validateTargetMetadata(input);
    // Shadow trees (#48): the tree scope of an element (0, the document, when absent), a host's shadow root and the count
    // of its element children, a slotted element's index among them; on the root, the count of shadow roots and their
    // stylesheets.
    for(const key of ['treeScope','shadowScope','lightElements','slotIndex']) if(input[key]!==undefined && !(Number.isSafeInteger(input[key]) && input[key]>=0)) throw new TypeError(`Invalid box ${key}`);
    if(parent && (input.treeScopes!==undefined || input.shadowSheets!==undefined)) throw new TypeError('Shadow stylesheets belong to the root box');
    if(input.treeScopes!==undefined && !(Number.isSafeInteger(input.treeScopes) && input.treeScopes>0)) throw new TypeError('Invalid box treeScopes');
    if(input.shadowSheets!==undefined && (!Array.isArray(input.shadowSheets) || input.shadowSheets.some((x: { css: string; treeScope: number; file: string })=>!object(x) || typeof x.css!=='string' || !(Number.isSafeInteger(x.treeScope) && x.treeScope>0 && x.treeScope<=(input.treeScopes ?? 0)) || typeof x.file!=='string'))) throw new TypeError('Invalid box shadowSheets');
    const path=input.path ?? (parent ? `${parent}/${index}` : name);
    if(!path || paths.has(path) || (parent && !path.startsWith(parent+'/'))) throw new TypeError('Box paths must be unique and nested below their parent');
    paths.add(path);
    if(input.metaViewport!==undefined && typeof input.metaViewport!=='string') throw new TypeError('Invalid box metaViewport');
    if(input.pragmaLang!==undefined && typeof input.pragmaLang!=='string') throw new TypeError('Invalid box pragmaLang');
    const box: Record<string, any>={...(input.metaViewport!==undefined ? {metaViewport:input.metaViewport} : {}),...(input.pragmaLang!==undefined ? {pragmaLang:input.pragmaLang} : {}),tag:input.tag,classes:[...(input.classes ?? [])],id:input.id,...(input.lang!==undefined ? {lang:input.lang} : {}),...(input.named ? {named:input.named} : {}),...(input.ariaHidden ? {ariaHidden:input.ariaHidden} : {}),...(input.focusable!==undefined ? {focusable:input.focusable} : {}),...(input.references!==undefined ? {references:input.references==='dynamic' ? 'dynamic' : [...input.references]} : {}),...(input.tabIndex!==undefined ? {tabIndex:input.tabIndex} : {}),...(input.labelledBy!==undefined ? {labelledBy:input.labelledBy==='dynamic' ? 'dynamic' : [...input.labelledBy]} : {}),...(input.equivalent!==undefined ? {equivalent:input.equivalent} : {}),...(input.essential!==undefined ? {essential:input.essential} : {}),...(input.alt!==undefined ? {alt:input.alt} : {}),...(input.inputType!==undefined ? {inputType:input.inputType} : {}),...(input.labelFor!==undefined ? {labelFor:input.labelFor} : {}),...(input.placeholder ? {placeholder:true} : {}),...(input.placeholderAttr ? {placeholderAttr:true} : {}),...(input.role!==undefined ? {role:input.role} : {}),...(input.inputName!==undefined ? {inputName:input.inputName} : {}),...(input.headers!==undefined ? {headers:input.headers==='dynamic' ? 'dynamic' : [...input.headers]} : {}),...(input.ariaLabel!==undefined ? {ariaLabel:input.ariaLabel} : {}),...(input.href!==undefined ? {href:input.href} : {}),...(input.textContent!==undefined ? {textContent:input.textContent} : {}),...(input.aria!==undefined ? {aria:{...input.aria}} : {}),...(input.nameSource!==undefined ? {nameSource:input.nameSource} : {}),...(input.value!==undefined ? {value:input.value} : {}),...(input.autocomplete!==undefined ? {autocomplete:input.autocomplete} : {}),...(input.scope!==undefined ? {scope:input.scope} : {}),...(input.controls ? {controls:true} : {}),...(input.autoplay ? {autoplay:true} : {}),...(input.muted ? {muted:true} : {}),...(input.trackKind!==undefined ? {trackKind:input.trackKind} : {}),...(input.accessKey!==undefined ? {accessKey:input.accessKey} : {}),...(input.ismap ? {ismap:true} : {}),...(input.colSpan!==undefined ? {colSpan:input.colSpan} : {}),...(input.hiddenAttr!==undefined ? {hiddenAttr:input.hiddenAttr} : {}),...(input.inert!==undefined ? {inert:input.inert} : {}),...(input.autofocus!==undefined ? {autofocus:input.autofocus} : {}),...(input.popover!==undefined ? {popover:input.popover} : {}),...(input.inlineStyle!==undefined ? {inlineStyle:input.inlineStyle} : {}),...(input.dirAttr!==undefined ? {dirAttr:input.dirAttr} : {}),...(input.runs!==undefined ? {runs:[...input.runs]} : {}),...(input.target!==undefined ? {target:input.target} : {}),...(input.buttonType!==undefined ? {buttonType:input.buttonType} : {}),...(input.nativeStates!==undefined ? {nativeStates:{...input.nativeStates}} : {}),...(input.disabledAttr!==undefined ? {disabledAttr:input.disabledAttr} : {}),...(input.implied===true ? {implied:true} : {}),...(Array.isArray(input.inertAttributes) && input.inertAttributes.every((a: string)=>typeof a==='string') ? {inertAttributes:[...input.inertAttributes]} : {}),...(Array.isArray(input.notAttributes) && input.notAttributes.every((a: string)=>typeof a==='string') ? {notAttributes:[...input.notAttributes]} : {}),...(input.canvasSize && typeof input.canvasSize==='object' ? {canvasSize:{width:input.canvasSize.width,height:input.canvasSize.height}} : {}),...(['implied','unclosed','fostered','nested-form','dropped','auto-closed'].includes(input.restructured) ? {restructured:input.restructured} : {}),...(Array.isArray(input.droppedTags) ? {droppedTags:input.droppedTags.map(String)} : {}),...(typeof input.writtenIn==='string' ? {writtenIn:input.writtenIn} : {}),...(typeof input.paragraphFlow==='string' ? {paragraphFlow:input.paragraphFlow} : {}),...(input.imageSize!==undefined ? {imageSize:{...input.imageSize}} : {}),...(input.svgSize!==undefined ? {svgSize:structuredClone(input.svgSize)} : {}),...(input.detailsOpen!==undefined ? {detailsOpen:input.detailsOpen} : {}),...(input.dialogOpen!==undefined ? {dialogOpen:input.dialogOpen} : {}),...(input.attributes!==undefined ? {attributes:{...input.attributes}} : {}),...(input.rowSpan!==undefined ? {rowSpan:input.rowSpan} : {}),owner:input.owner ?? name,path,
      ...(input.source ? {source:{...input.source}} : {}),children:[],text:input.text ?? false,
      ...(input.whitespace || input.spacesBefore?.length ? {whitespace:true} : {}),
      ...(input.spacesBefore!==undefined ? {spacesBefore:[...input.spacesBefore]} : {}),
      ...(input.oneTextNode ? {oneTextNode:true} : {}),
      ...(input.targets?.length ? {targets:[...input.targets]} : {}),...(input.targetIdentity ? {targetIdentity:input.targetIdentity} : {}),
      documentRoot:input.documentRoot ?? (!parent && input.tag==='html'),
      ...(!parent && input.pageContent && input.tag!=='html' ? {pageContent:true} : {}),
      ...(input.layoutContracts ? {layoutContracts:structuredClone(input.layoutContracts)} : {}),
      ...(input.boundaries ? {boundaries:input.boundaries.map((b: { kind: string; name?: string })=>({...b}))} : {}),
      ...(input.svgHasContent ? {svgHasContent:true} : {}),
      ...(input.svgTree ? {svgTree:structuredClone(input.svgTree)} : {}),
      ...(typeof input.frameBorder==='string' ? {frameBorder:input.frameBorder} : {}),
      ...(input.treeScope ? {treeScope:input.treeScope} : {}),...(input.shadowScope ? {shadowScope:input.shadowScope,lightElements:input.lightElements ?? 0} : {}),...(input.slotIndex!==undefined ? {slotIndex:input.slotIndex} : {}),
      ...(input.treeScopes ? {treeScopes:input.treeScopes} : {}),...(input.shadowSheets ? {shadowSheets:input.shadowSheets.map((x: { css: string; treeScope: number; file: string })=>({css:x.css,treeScope:x.treeScope,file:x.file}))} : {})};
    box.label=box.id ? `#${box.id}` : box.classes.length ? box.classes.map((c: string)=>`.${c}`).join('') : `${box.tag}@${path}`;
    // What is not modeled on this box: Unknown where the layout reaches it (the engine throws there), so the rest of the
    // page is still laid out and a hidden box changes nothing.
    if(input.adapterUnknowns!==undefined && (!Array.isArray(input.adapterUnknowns) || input.adapterUnknowns.some((u: { code: string; message: string })=>!object(u) || typeof u.code!=='string' || typeof u.message!=='string'))) throw new TypeError('Invalid box adapterUnknowns');
    if(input.adapterUnknowns?.length) box.$unknowns=input.adapterUnknowns.map((u: { code: string; message: string })=>({code:u.code,message:u.message}));
    const unknown=(code: string,message: string)=>(box.$unknowns ??= []).push({code,message});
    // In a shadow tree, a slot (display: contents) and a style (its sheet applies to the tree); a custom element that hosts
    // a shadow root (what it renders is that tree).
    const shadowTag=(box.treeScope && ['slot','style'].includes(box.tag)) || (box.shadowScope && box.tag.includes('-'));
    if(!boxTags.has(box.tag) && !placeholderTags.has(box.tag) && !shadowTag && !lightElements.has(box.tag)) unknown('U_LAYOUT_ELEMENT',`Native or foreign element needs a size adapter: ${box.tag}`);
    box.children=(input.children ?? []).map((child: Box,i: number)=>visit(child,path,i,depth+1));
    // Phrasing children of a text leaf are inline content of that leaf (not layout children).
    if(box.text && box.children.length && box.children.every(phrasing)) { box.inline=box.children; box.children=[]; }
    // A table cell's text runs between block children are anonymous block boxes in DOM order (CSS 2 §9.2.1.1);
    // selectors never match them and their sizes come from the cell contract's textRuns.
    if(box.text && box.children.length && ['td','th'].includes(box.tag) && input.runs && !box.children.some(phrasing) && !input.runs.some((run: string)=>typeof run==='string' && htmlTrim(run)==='dynamic')) {
      let k=0;
      // (Runs keep the white space at their edges, and a white-space-only run between elements: the anonymous blocks
      // hold the text without it.)
      box.children=input.runs.filter((run: number | string)=>typeof run==='number' || /[^\t\n\r ]/.test(run)).map((run: string)=>typeof run==='number' ? box.children[run] : {tag:'#anonymous',classes:[],anonymous:true,text:true,textContent:htmlTrim(run),children:[],path:`${path}/t${k}`,label:`${box.label}::text(${k++})`,owner:box.owner});
      box.anonymousRuns=k; box.text=false;
    }
    // A drop-down's options are not laid out as boxes, and a width the CSS gives it does not depend on them. A list box
    // shows them. What is not modeled in them (an element other than an option or an hr) is Unknown on the select.
    if(box.tag==='select') for(const name of ['multiple','size']) if(input.attributes && Object.hasOwn(input.attributes,name) && !box.$unknowns?.length) unknown('U_LAYOUT_ELEMENT',`Native or foreign element needs a size adapter: select with ${name} (a list box)`);
    if(box.tag==='select') { const inner=[]; (function walk(b){ for(const c of b.children ?? []) { if(c.tag==='hr') continue; if(['option','optgroup'].includes(c.tag)) { c.$unknowns=c.$unknowns?.filter((u: { message: string })=>!u.message.endsWith(`size adapter: ${c.tag}`)); if(!c.$unknowns?.length) delete c.$unknowns; } if(c.$unknowns) inner.push(...c.$unknowns); walk(c); } })(box); if(inner.length) (box.$unknowns ??= []).push(...inner); }
    if(box.text && box.children.length) unknown('U_LAYOUT_STRUCTURE',`${box.label} mixes text with child elements: wrap the text in its own element (a span) so it is not an anonymous box (anonymous flex, grid and block boxes beside elements are not modeled)`);
    return box;
  }
  const root=visit(tree,undefined,0,0);
  // dir=auto: the first strong character of the element's text, skipping descendants with their own dir (HTML
  // directionality; measured in Chromium). The order of an element's own text and its children is not kept, so an
  // element with both strong own text and strong text in children stays auto (Unknown).
  const rtl=/[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF\u{10800}-\u{10FFF}\u{1E800}-\u{1EFFF}]/u, letter=/\p{L}/u;
  const strong=(text: string | undefined)=>{ for(const ch of text ?? '') { if(rtl.test(ch)) return 'rtl'; if(letter.test(ch)) return 'ltr'; } return null; };
  const first=(box: Box,top: boolean): any=>{
    if(!top && box.dirAttr!==undefined) return null;
    const elements=[...(box.children ?? []),...(box.inline ?? [])];
    // With the DOM order (runs) the first strong character is exact; without it own text and children may not mix.
    if(box.runs) { for(const run of box.runs) { const found: any=typeof run==='number' ? first(elements[run],false) : htmlTrim(run)==='dynamic' ? 'ambiguous' : strong(run); if(found) return found; } return null; }
    const own=strong(box.textContent), kids=elements.map((child): any=>first(child,false)).filter(Boolean);
    if(kids.includes('ambiguous') || (own && kids.length)) return 'ambiguous';
    return own ?? kids[0] ?? null;
  };
  (function resolve(box: Box) {
    if(box.dirAttr==='auto') { const found=first(box,true); if(found!=='ambiguous') box.dirAttr=found ?? 'ltr'; }
    for(const child of [...(box.children ?? []),...(box.inline ?? [])]) resolve(child);
  })(root as Box);
  // disabled (for :disabled / :enabled): a form control with its own disabled attribute, or inside a disabled fieldset
  // (but not inside that fieldset's first legend), HTML §4.10.18.2. 'dynamic' propagates likewise.
  // (An option or optgroup is not disabled by a fieldset: an option is by its own attribute or its optgroup's —
  // measured in Chromium, Firefox and WebKit.)
  const formTags=['button','input','select','textarea','fieldset'];
  const join=(a: any,b: boolean)=>a===true || b===true ? true : a==='dynamic' || (b==='dynamic' as any) ? 'dynamic' : false;
  // In a disabled select (its own attribute or a disabled fieldset), Chromium and WebKit match :disabled on its options
  // and optgroups and Firefox does not (measured): 'dynamic' there, which keeps a rule that depends on it Unknown.
  (function walk(box: Box,inherited,group,select=false) {
    const own=box.disabledAttr;
    if(formTags.includes(box.tag)) box.disabled=join(own,inherited);
    else if(box.tag==='optgroup') box.disabled=join(own,false);
    else if(box.tag==='option') box.disabled=join(own,group);
    if(['option','optgroup'].includes(box.tag) && box.disabled===false && select) box.disabled='dynamic';
    const passes=box.tag==='fieldset' && own!==undefined ? (own===true || inherited===true ? true : 'dynamic') : inherited;
    const children=[...(box.children ?? []),...(box.inline ?? [])];
    const legend=box.tag==='fieldset' ? children.find(c=>c.tag==='legend') : undefined;
    const inSelect=box.tag==='select' ? box.disabled!==false : select;
    for(const child of children) walk(child,child===legend && box.tag==='fieldset' ? inherited : passes as any,box.tag==='optgroup' ? box.disabled : false as any,inSelect);
  })(root as Box,false,false,false);
  // inert: the subtree takes no focus and is hidden from assistive technology (Chromium: skipped by Tab, ignored in the AX tree).
  (function walk(box: Box,inert) {
    if(box.inert==='dynamic') diagnostics.push({code:'U_LAYOUT_ELEMENT',severity:'unknown',message:`${box.tag}: a dynamic inert attribute decides focus and exposure`});
    const now=inert || box.inert===true;
    if(now) { box.focusable=false; delete box.tabIndex; box.inertSubtree=true; if(box.inert===true) box.ariaHidden=true; }
    for(const child of [...(box.children ?? []),...(box.inline ?? [])]) walk(child,now);
  })(root as Box,false);
  return {root,diagnostics};
}
