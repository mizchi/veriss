import { q, cmp } from './linear.ts';
import { simpleSelector } from './css.ts';
import { validateFontContract, validateTextMetrics } from './text-font.ts';
import { validateControlContract } from './control-contract.ts';
import type { BoxContract } from './types.ts';
export const boxTags: Set<string> = new Set('canvas template datalist dialog details summary svg html body button div main aside section article nav header footer p span a strong em b i small h1 h2 h3 h4 h5 h6 output label img input select textarea ul ol li form table caption thead tbody tfoot tr th td fieldset legend iframe video audio track source picture dl dt dd marquee'.split(' '));
// Form controls and images have UA intrinsic sizes and padding: checked only with resets and explicit sizes.
export const controlTags: Set<string> = new Set(['button', 'input', 'select', 'textarea']), replacedTags: Set<string> = new Set(['img', 'input', 'select', 'textarea']);
const ancestorTags=new Set([...boxTags].filter(tag=>!['button', 'img', 'input', 'select', 'textarea'].includes(tag)));
const supportedOptions = new Set(['hinge', 'frames', 'ua', 'knownFonts', 'scope', 'reportTextFonts', 'reportControlStyles', '$textFontsOnly', 'reportHiddenBoxes', 'defaultFontSize', 'defaultColors', 'scrollIntent', 'name', 'css', 'cssFile', 'reset', 'ancestors', 'viewport', 'hostInset', 'hostBlockInset', 'block', 'boxes', 'boxesByPath', 'scrollbars', 'integrity', 'accessibility', 'selectors', 'images', 'trustImageAttributes', 'devicePixelRatios', '$devicePixelRatio', '$animationFrame', '$slideVariant', 'safeArea', 'shorthandConflicts', 'listeners', 'experimental_plugin']);
export const supportedContract: Set<string> = new Set(['placeholderInlineSize', 'minInlineSize', 'maxInlineSize', 'minBlockSize', 'intrinsicBlockSize', 'wrap', 'wrapping', 'overflow', 'overflowBlock', 'font', 'textMetrics', 'textRuns', 'edgeContract', 'intrinsicLow', 'intrinsicBlockUpperBound', 'placement', 'control']);
function finiteSize(value: number, name: string) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1_000_000) throw new Error(`Invalid layout ${name}`);
  return q(value);
}
export function validateOptions(options: any): any {
  // experimental_plugin (unstable: its shape may change in any release): caller-supplied knowledge the markup cannot
  // carry, as [{name, customElements?}]. customElements: {tag: 'light'} — the autonomous custom element renders its own
  // children (no shadow root), so it is laid out as an element with no UA style (checklist I48).
  if (options.experimental_plugin !== undefined) experimentalPlugins(options.experimental_plugin);
  if (!options || Object.keys(options).some(key => !supportedOptions.has(key))) throw new Error('Invalid layout options');
  if (typeof options.css !== 'string' || options.css.length > 1_000_000) throw new Error('Invalid layout CSS input');
  if (options.knownFonts !== undefined && (!Array.isArray(options.knownFonts) || options.knownFonts.length > 256 || options.knownFonts.some((f: string) => typeof f !== 'string' || f.length > 256))) throw new Error('Invalid layout knownFonts: a list of font family names');
  if (options.scope !== undefined && (typeof options.scope !== 'object' || !['scoped', 'global'].includes(options.scope?.mode) || (options.scope.owned !== undefined && (!Array.isArray(options.scope.owned) || options.scope.owned.some((c: string) => typeof c !== 'string'))) || (options.scope.firstLine !== undefined && !Number.isSafeInteger(options.scope.firstLine)) || (options.scope.lastLine !== undefined && !Number.isSafeInteger(options.scope.lastLine)) || (options.scope.ancestors !== undefined && options.scope.ancestors !== 'scoped') || (options.scope.reaching !== undefined && (!Array.isArray(options.scope.reaching) || options.scope.reaching.some((c: any) => typeof c !== 'string'))))) throw new Error("Invalid layout options: scope must be { mode: 'scoped' | 'global', owned?: string[], firstLine?: integer, lastLine?: integer, ancestors?: 'scoped', reaching?: string[] }");
  if (options.scrollIntent !== undefined && !['css', 'contract'].includes(options.scrollIntent)) throw new Error("Invalid layout options: scrollIntent must be 'css' or 'contract'");
  if (options.shorthandConflicts !== undefined && !['error', 'warning'].includes(options.shorthandConflicts)) throw new Error("Invalid layout options: shorthandConflicts must be 'error' or 'warning'");
  if (options.defaultColors !== undefined && typeof options.defaultColors !== 'boolean') throw new Error('Invalid layout options: defaultColors must be a boolean');
  if (options.defaultFontSize !== undefined && !(typeof options.defaultFontSize === 'number' && options.defaultFontSize > 0 && options.defaultFontSize <= 200)) throw new Error('Invalid layout options: defaultFontSize must be a positive px number');
  // devicePixelRatios: the device resolutions (dppx) the page is checked under; resolution media queries and
  // density srcset candidates branch on them.
  if (options.devicePixelRatios !== undefined && (!Array.isArray(options.devicePixelRatios) || !options.devicePixelRatios.length || options.devicePixelRatios.length > 8
    || options.devicePixelRatios.some((r: number | string) => typeof r !== 'number' || !/^\d{1,2}(?:\.\d{1,3})?$/.test(String(r)) || r <= 0) || new Set(options.devicePixelRatios).size !== options.devicePixelRatios.length)) throw new Error('Invalid devicePixelRatios option: 1 to 8 distinct positive numbers (dppx, at most three decimals)');
  // $devicePixelRatio (internal): the one ratio of an analysed case, from devicePixelRatios.
  if (options.$devicePixelRatio !== undefined && !options.devicePixelRatios?.includes(options.$devicePixelRatio)) throw new Error('Invalid layout options');
  // $animationFrame (internal): the re-layout of one box at one keyframe's layout declarations.
  if (options.$animationFrame !== undefined && (typeof options.$animationFrame?.path !== 'string' || typeof options.$animationFrame?.css !== 'string')) throw new Error('Invalid layout options');
  if (options.$slideVariant !== undefined && options.$slideVariant !== true) throw new Error('Invalid layout options');
  // hinge: a dual-screen device's hinge in viewport px ({left, top, width, height}): what lies under it is not shown.
  if (options.reportHiddenBoxes !== undefined && typeof options.reportHiddenBoxes !== 'boolean') throw new TypeError('Invalid reportHiddenBoxes option');
  if (options.hinge !== undefined && (!options.hinge || typeof options.hinge !== 'object' || Object.keys(options.hinge).some(k => !['left', 'top', 'width', 'height'].includes(k)) || ['left', 'top', 'width', 'height'].some(k => typeof options.hinge[k] !== 'number' || !Number.isFinite(options.hinge[k]) || options.hinge[k] < 0))) throw new Error('Invalid hinge');
  // safeArea: the device's safe-area insets in px ({top, right, bottom, left}), used by env(safe-area-inset-*) when the
  // page declares viewport-fit=cover.
  if (options.safeArea !== undefined && (!options.safeArea || typeof options.safeArea !== 'object' || Object.keys(options.safeArea).some(k => !['top', 'right', 'bottom', 'left'].includes(k)) || Object.values(options.safeArea).some((v: any) => !Number.isInteger(v) || v < 0 || v > 200))) throw new Error('Invalid safeArea option: {top, right, bottom, left} in whole px (0 to 200)');
  // frames (#50): what a frame's document holds, as the caller read it on its own (with veriss or a browser): selector, a
  // simple selector of the iframe; paintsContent, false when its content paints nothing but a flat background;
  // contentBlockSize, its content's laid-out height in px; controls, the visible hit-testable controls in it; dismiss,
  // whether one of them closes or dismisses it.
  if (options.frames !== undefined && (!Array.isArray(options.frames) || options.frames.length > 256 || options.frames.some((f: any) => !f || typeof f !== 'object'
    || Object.keys(f).some(k => !['selector', 'paintsContent', 'contentBlockSize', 'controls', 'dismiss'].includes(k))
    || typeof f.selector !== 'string' || !f.selector || f.selector.length > 256 || !simpleSelector.test(f.selector)
    || typeof f.paintsContent !== 'boolean' || typeof f.dismiss !== 'boolean' || !Number.isSafeInteger(f.controls) || f.controls < 0
    || (f.contentBlockSize !== undefined && (typeof f.contentBlockSize !== 'number' || !Number.isFinite(f.contentBlockSize) || f.contentBlockSize < 0 || f.contentBlockSize > 1_000_000))))) throw new Error('Invalid frames option: [{selector, paintsContent, contentBlockSize?, controls, dismiss}]');
  // listeners (#51): the touchstart / touchmove / wheel listeners on a document root (window, document, html, body) of
  // the page or of a frame (frame: a simple selector of the iframe), as a capture step reads them
  // (DOMDebugger.getEventListeners); prevents: the capture step saw the handler cancel a synthetic event.
  if (options.listeners !== undefined && (!Array.isArray(options.listeners) || options.listeners.length > 256 || options.listeners.some((l: { frame?: string; target: string; type: string; passive?: boolean; prevents?: boolean } | null | undefined) => !l || typeof l !== 'object'
    || Object.keys(l).some(k => !['frame', 'target', 'type', 'passive', 'prevents'].includes(k)) || !['window', 'document', 'html', 'body'].includes(l.target)
    || !['touchstart', 'touchmove', 'wheel'].includes(l.type) || typeof l.passive !== 'boolean' || (l.prevents !== undefined && typeof l.prevents !== 'boolean')
    || (l.frame !== undefined && (typeof l.frame !== 'string' || !l.frame || l.frame.length > 256 || !simpleSelector.test(l.frame)))))) throw new Error('Invalid listeners option: [{frame?, target: window | document | html | body, type: touchstart | touchmove | wheel, passive, prevents?}]');
  // images: the natural size of static image files by src (read at build time), {src: {width, height}} in pixels.
  if (options.images !== undefined && (!options.images || typeof options.images !== 'object' || Array.isArray(options.images) || Object.keys(options.images).length > 1024
    || Object.values(options.images).some((size: any) => !size || Object.keys(size).some(k => !['width', 'height'].includes(k)) || !Number.isSafeInteger(size.width) || !Number.isSafeInteger(size.height) || size.width <= 0 || size.height <= 0))) throw new Error('Invalid images option: {src: {width, height}} with positive integer pixels');
  // trustImageAttributes: take an img's width/height attributes as its file's size where the file's is not in images.
  // The ratio they reserve (aspect-ratio: auto w / h) holds only until the file loads, so by default an img whose
  // geometry depends on it is Unknown (issue #55).
  if (options.trustImageAttributes !== undefined && typeof options.trustImageAttributes !== 'boolean') throw new Error('Invalid layout options: trustImageAttributes must be a boolean');
  if (options.name!==undefined && (typeof options.name!=='string' || !/^[A-Za-z][A-Za-z0-9_.-]{0,127}$/.test(options.name))) throw new Error('Invalid layout subject name');
  if (options.scrollbars!==undefined) {
    if (!Array.isArray(options.scrollbars) || !options.scrollbars.length || options.scrollbars.length>8 || new Set(options.scrollbars.map((p: { name: string; inlineSize: number; blockSize: number } | null | undefined)=>p?.name)).size!==options.scrollbars.length) throw new Error('Invalid scrollbar profiles');
    for(const profile of options.scrollbars) {
      if(!profile || typeof profile.name!=='string' || !/^[\w.-]{1,64}$/.test(profile.name) || Object.keys(profile).some(k=>!['name','inlineSize','blockSize','thinInlineSize','thinBlockSize'].includes(k))) throw new Error('Invalid scrollbar profile');
      for(const key of ['inlineSize','blockSize']) finiteSize(profile[key],key);
      for(const key of ['thinInlineSize','thinBlockSize']) if(profile[key]!==undefined) finiteSize(profile[key],key);
    }
  }
  if (options.reset !== undefined && (!Array.isArray(options.reset) || options.reset.length > 32 || options.reset.some((sheet: { css: string; file: string } | null | undefined) => !sheet || typeof sheet.css !== 'string' || Object.keys(sheet).some(k => !['css', 'file'].includes(k)) || (sheet.file !== undefined && typeof sheet.file !== 'string')))) throw new Error('Invalid reset stylesheet contract');
  if ((options.reset ?? []).reduce((n: number, sheet: { css: string; file: string }) => n + sheet.css.length, options.css.length) > 1_000_000) throw new Error('Reset and app CSS size limit exceeded');
  if (options.ancestors !== undefined && (!Array.isArray(options.ancestors) || options.ancestors.length > 32 || options.ancestors.some((ancestor: any) => !ancestor || !ancestorTags.has(ancestor.tag) || Object.keys(ancestor).some(k => !['tag', 'id', 'classes', 'lang'].includes(k)) || (ancestor.id !== undefined && typeof ancestor.id !== 'string') || (ancestor.lang !== undefined && typeof ancestor.lang !== 'string') || (ancestor.classes !== undefined && (!Array.isArray(ancestor.classes) || ancestor.classes.some((c: any) => typeof c !== 'string')))))) throw new Error('Invalid ancestor contract: use supported HTML elements');
  if (!options.viewport || Object.keys(options.viewport).some(key => !['min', 'max', 'height'].includes(key))) throw new Error('Invalid viewport contract');
  const min = finiteSize(options.viewport?.min, 'viewport minimum'), max = finiteSize(options.viewport?.max, 'viewport maximum');
  if (cmp(min, max) > 0) throw new Error('Invalid viewport interval');
  finiteSize(options.hostInset ?? 0, 'hostInset');
  finiteSize(options.hostBlockInset ?? 0, 'hostBlockInset');
  if (options.block !== undefined && typeof options.block !== 'boolean') throw new Error('Invalid block option');
  if (options.block === true && !options.viewport.height) throw new Error('Block checking requires a viewport height interval');
  if (options.viewport.height !== undefined) {
    const h = options.viewport.height;
    if (!h || typeof h !== 'object' || Array.isArray(h) || Object.keys(h).some(key => !['min', 'max'].includes(key)) || options.block === false) throw new Error('Invalid viewport height contract');
    if (cmp(finiteSize(h.min, 'viewport height'), finiteSize(h.max, 'viewport height')) > 0) throw new Error('Invalid viewport height interval');
  }
  if (options.integrity !== undefined && options.integrity !== false && options.integrity !== true && !(options.integrity && typeof options.integrity === 'object' && Object.keys(options.integrity).every(k => ['targetSize', 'protrusion'].includes(k)) && (options.integrity.targetSize === undefined || (Number.isFinite(options.integrity.targetSize) && options.integrity.targetSize >= 0 && options.integrity.targetSize <= 1000)) && [undefined, 'all', 'painted'].includes(options.integrity.protrusion))) throw new Error("Invalid integrity option: true or {targetSize, protrusion: 'all' | 'painted'}");
  if (options.accessibility !== undefined && options.accessibility !== false && options.accessibility !== true && !(options.accessibility && typeof options.accessibility === 'object' && Object.keys(options.accessibility).every(k => ['contrast', 'targetSize', 'targetLevel', 'profile', 'document'].includes(k)) && [undefined, 'all', 'core'].includes(options.accessibility.profile) && [undefined, 'page', 'embedded'].includes(options.accessibility.document) && [undefined, 'AA', 'AAA'].includes(options.accessibility.contrast) && [undefined, 'AA', 'AAA'].includes(options.accessibility.targetLevel) && (options.accessibility.targetSize === undefined || (Number.isFinite(options.accessibility.targetSize) && options.accessibility.targetSize > 0 && options.accessibility.targetSize <= 1000)))) throw new Error("Invalid accessibility option: true or {contrast: 'AA' | 'AAA', targetLevel: 'AA' | 'AAA', targetSize, profile: 'all' | 'core', document: 'page' | 'embedded'}");
  for (const boxes of [options.boxes, options.boxesByPath]) if (boxes === null || (boxes !== undefined && (typeof boxes !== 'object' || Array.isArray(boxes)))) throw new Error('Invalid box contracts');
  // A contract; textRuns (a table cell's anonymous text blocks, in DOM order) holds one plain contract per text run.
  const validateContract = (contract: BoxContract | null | undefined, nested: string | boolean) => {
    if (!contract || typeof contract !== 'object' || Object.keys(contract).some(key => !supportedContract.has(key) || (nested && key === 'textRuns'))) throw new Error('Invalid box contract');
    // edgeContract: the same wrapping text measured for element edges inside it (a contract of kind lines whose pairs
    // counts differ with element edges; the engine takes it for a box with inline elements).
    if (contract.edgeContract !== undefined) {
      if (nested === 'edge' || contract.textMetrics?.kind !== 'lines' || typeof contract.textMetrics.kerning !== 'boolean' || contract.edgeContract?.textMetrics?.kind !== 'lines' || contract.edgeContract.textMetrics.text !== contract.textMetrics.text) throw new Error('Invalid edgeContract: it belongs to a wrapping text contract measured for kerning, for the same text');
      validateContract(contract.edgeContract, 'edge');
    }
    if (contract.textRuns !== undefined) { if (!Array.isArray(contract.textRuns) || !contract.textRuns.length || contract.textRuns.length > 64) throw new Error('Invalid textRuns contract'); contract.textRuns.forEach((run: BoxContract) => validateContract(run, true)); }
      if (contract.minInlineSize !== undefined) finiteSize(contract.minInlineSize, 'minInlineSize');
      // maxInlineSize: the trusted max-content width (one unbroken line), for automatic table columns.
      if (contract.maxInlineSize !== undefined) { finiteSize(contract.maxInlineSize, 'maxInlineSize'); if (contract.minInlineSize === undefined || contract.maxInlineSize < contract.minInlineSize) throw new Error('maxInlineSize needs a minInlineSize no larger than it'); }
      // intrinsicLow: the least min-content and max-content widths a browser may take where they may be less than
      // minInlineSize and maxInlineSize (a layout that depends on them is checked at both).
      if (contract.intrinsicLow !== undefined) {
        const low = contract.intrinsicLow;
        if (!low || typeof low !== 'object' || Object.keys(low).some(k => !['minInlineSize', 'maxInlineSize'].includes(k)) || contract.minInlineSize === undefined || (low.maxInlineSize === undefined) !== (contract.maxInlineSize === undefined)) throw new Error('Invalid intrinsicLow: {minInlineSize, maxInlineSize} below the contract\'s');
        finiteSize(low.minInlineSize, 'intrinsicLow.minInlineSize');
        if (low.minInlineSize > contract.minInlineSize || (low.maxInlineSize !== undefined && (finiteSize(low.maxInlineSize, 'intrinsicLow.maxInlineSize'), low.maxInlineSize > contract.maxInlineSize! || low.maxInlineSize < low.minInlineSize))) throw new Error('Invalid intrinsicLow: {minInlineSize, maxInlineSize} below the contract\'s');
      }
      if (contract.placement !== undefined) {
        const { targets, outset, under } = contract.placement;
        if (!['none', 'any', 'small'].includes(targets) || typeof under !== 'boolean' || !outset || Object.keys(outset).length !== 4 || !['top', 'right', 'bottom', 'left'].every(side => Object.hasOwn(outset, side))) throw new Error('Invalid placement contract');
        for (const [side, value] of Object.entries(outset)) finiteSize(value as number, `placement outset ${side}`);
      }
      if (contract.control !== undefined) validateControlContract(contract.control);
      if (contract.minBlockSize !== undefined) finiteSize(contract.minBlockSize, 'minBlockSize');
      if (contract.intrinsicBlockSize !== undefined) {
        if (Array.isArray(contract.intrinsicBlockSize)) {
          const profile = contract.intrinsicBlockSize;
          const bound = Boolean(contract.textMetrics?.linesBound);
          if (!profile.length || profile.length > (contract.textMetrics?.kind === 'lines' || bound ? 256 : 32)) throw new Error('Invalid intrinsic block profile');
          let previous = -1;
          for (const entry of profile) {
            finiteSize(entry.atLeastInlineSize, 'profile width');
            // null: a derived line profile with no determined count at these widths.
            // (and for a lines: N bound, where it is not decided, or exceeds: where a string takes more lines.)
            if (!(entry.blockSize === null && (contract.textMetrics?.kind === 'lines' || bound))) finiteSize(entry.blockSize, 'profile blockSize');
            if (entry.exceeds !== undefined && !(bound && entry.blockSize === null && Number.isSafeInteger(entry.exceeds?.lines) && typeof entry.exceeds.text === 'string' && Object.keys(entry.exceeds).length === 2)) throw new Error('Invalid intrinsic block profile exceeds');
            if (entry.atLeastInlineSize <= previous || Object.keys(entry).some(k => !['atLeastInlineSize', 'blockSize', 'exceeds'].includes(k))) throw new Error('Invalid intrinsic block profile order');
            previous = entry.atLeastInlineSize;
          }
        } else finiteSize(contract.intrinsicBlockSize, 'intrinsicBlockSize');
      }
      // intrinsicBlockUpperBound: the profile bounds the text's height from above (lines: N); only with a lines bound.
      if (contract.intrinsicBlockUpperBound !== undefined && !(contract.intrinsicBlockUpperBound === true && contract.textMetrics?.linesBound && Array.isArray(contract.intrinsicBlockSize))) throw new Error('Invalid intrinsicBlockUpperBound');
      if (contract.wrap !== undefined && !['normal', 'anywhere', 'nowrap', 'one-line'].includes(contract.wrap)) throw new Error('Invalid wrap contract');
      if (contract.wrapping !== undefined && !(contract.wrapping && Object.keys(contract.wrapping).sort().join() === 'overflowWrap,whiteSpace' && Object.values(contract.wrapping).every(v => typeof v === 'string'))) throw new Error('Invalid wrapping contract');
      if (contract.font !== undefined) {
        validateFontContract(contract.font);
        if (contract.font.lineHeight === undefined && (contract.intrinsicBlockSize !== undefined || contract.textMetrics !== undefined || contract.font.ascent !== undefined)) throw new Error('A font contract without lineHeight gives widths only: leave out intrinsicBlockSize, textMetrics and ascent/descent');
      }
      if (contract.textMetrics !== undefined) {
        validateTextMetrics(contract.textMetrics);
        if (!contract.font || contract.minInlineSize === undefined) throw new Error('Derived text metrics require the font contract and minInlineSize they were derived for');
      }
      if (contract.overflow !== undefined && !['fit', 'scroll', 'clip', 'visible'].includes(contract.overflow)) throw new Error('Invalid overflow contract');
      if (contract.overflowBlock !== undefined && !['fit', 'scroll', 'clip', 'visible'].includes(contract.overflowBlock)) throw new Error('Invalid block overflow contract');
  };
  for (const [selector, contract] of Object.entries(options.boxes ?? {})) {
    // A contract may size a generated box: `.card::before` / `.card::after`.
    if (!selector || !simpleSelector.test(selector.replace(/::(?:before|after)$/, ''))) throw new Error('Invalid box contract');
    validateContract(contract!, false);
  }
  for (const contract of Object.values(options.boxesByPath ?? {})) validateContract(contract as BoxContract, false);
  return { min, max, minInclusive: true, maxInclusive: true };
}

// (Only the names the box tree carries — [a-z][a-z0-9-]* — though . and _ are valid in a custom element name.)
const customElementName = /^[a-z][a-z0-9]*-[a-z0-9-]*$/;
// The plugins of experimental_plugin, validated (unstable API).
export function experimentalPlugins(plugins: any): any {
  if (plugins === undefined) return [];
  const invalid = () => { throw new Error("Invalid experimental_plugin option: [{name, customElements?: {'custom-tag': 'light'}}] (unstable)"); };
  if (!Array.isArray(plugins) || plugins.length > 16) invalid();
  for (const p of plugins) {
    if (!p || typeof p !== 'object' || Array.isArray(p) || Object.keys(p).some(k => !['name', 'customElements'].includes(k)) || typeof p.name !== 'string' || !/^[A-Za-z][\w.-]{0,63}$/.test(p.name)) invalid();
    const c = p.customElements;
    if (c !== undefined && (!c || typeof c !== 'object' || Array.isArray(c) || Object.keys(c).length > 256 || Object.entries(c).some(([tag, how]) => tag.length > 64 || !customElementName.test(tag) || how !== 'light'))) invalid();
  }
  return plugins;
}
// The custom elements the plugins say render their own children.
export const lightCustomElements = (plugins: any): Set<unknown> => new Set(experimentalPlugins(plugins).flatMap((p: any) => Object.entries(p.customElements ?? {}).filter(([, how]) => how === 'light').map(([tag]) => tag)));
