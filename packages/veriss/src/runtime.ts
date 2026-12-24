// Observation is local to this document. Browser attribution identifies shifted nodes, not the cause.
import {verissValue} from './veriss-attribute.ts';
import type {CriticalPath, ShiftTarget} from './critical.ts';

export interface ShiftRect { x: number; y: number; width: number; height: number }
export interface ObservedShift {
  startTime: number;
  value: number;
  cls: number;
  sources: {
    selector: string | null;
    line: number | null;
    contract: string | null;
    target: ShiftTarget | null;
    previousRect: ShiftRect;
    currentRect: ShiftRect;
  }[];
}


const noshift = (el: any) => el.hasAttribute('data-veriss') ? verissValue(el.getAttribute('data-veriss'), 'noshift') : undefined;
const rect = ({x, y, width, height}: { x: number; y: number; width: number; height: number }) => ({x, y, width, height});

function locate(node: any) {
  if (!node?.isConnected || node.getRootNode() !== node.ownerDocument) return null;
  const parts = [];
  for (let el = node; el; el = el.parentElement) {
    if (el.id) {
      const id = '#' + CSS.escape(el.id);
      if (el.ownerDocument.querySelectorAll(id).length === 1) { parts.unshift(id); break; }
    }
    let index = 1;
    for (let prev = el.previousElementSibling; prev; prev = prev.previousElementSibling) index++;
    parts.unshift(`${CSS.escape(el.localName)}:nth-child(${index})`);
  }
  return parts.join(' > ');
}

function describe(source: any, contracts: Map<any, any>) {
  const el = source.node?.nodeType === 1 ? source.node : source.node?.parentElement;
  let anchor = el ?? null;
  while (anchor && noshift(anchor) === undefined) anchor = anchor.parentElement;
  const contract = anchor ? noshift(anchor) : null;
  // Names are scoped to components in the adapters. A page-level join needs an unambiguous instance.
  let target = null;
  if (contract && source.node === anchor && el.isConnected && el.getRootNode() === el.ownerDocument) {
    const named = contracts.get(contract);
    if (named && [...el.ownerDocument.querySelectorAll('[data-veriss]')].filter(e => noshift(e) === contract).length === 1) target = named;
  }
  const line = Number(el?.getAttribute('data-veriss-src-line'));
  return {selector: locate(el), line: Number.isSafeInteger(line) && line > 0 ? line : null,
    contract, target, previousRect: rect(source.previousRect), currentRect: rect(source.currentRect)};
}

export function observeLayoutShifts({criticalPath, onShift}: {
  criticalPath?: Pick<CriticalPath, 'contracts'>;
  onShift?: (event: ObservedShift) => void;
} = {}): {
  readonly supported: boolean;
  readonly cls: number | null;
  assertBudget(max?: number): void;
  disconnect(): void;
} {
  const Observer = globalThis.PerformanceObserver;
  const supported = Observer?.supportedEntryTypes?.includes('layout-shift') ?? false;
  const contracts = new Map<string, ShiftTarget | null>();
  for (const target of criticalPath?.contracts ?? []) contracts.set(target.name, contracts.has(target.name) ? null : target);
  let first: any, previous: any, largest: any, peakShift: any, sum = 0, peak = 0;
  function consume(entries: any) {
    for (const e of entries) {
      if (e.hadRecentInput || e.value <= 0) continue;
      if (first === undefined || e.startTime - previous >= 1000 || e.startTime - first >= 5000) {
        first = e.startTime;
        sum = 0;
        largest = null;
      }
      previous = e.startTime;
      sum += e.value;
      const event = {startTime: e.startTime, value: e.value, cls: Math.max(peak, sum),
        sources: (e.sources ?? []).map((s: any) => describe(s, contracts))};
      if (!largest || event.value > largest.value) largest = event;
      if (sum > peak) { peak = sum; peakShift = largest; }
      onShift?.(event);
    }
  }
  const observer = supported ? new Observer(list => consume(list.getEntries())) : null;
  observer?.observe({type: 'layout-shift', buffered: true});
  const flush = () => { if (observer) consume(observer.takeRecords()); };
  return {
    supported,
    get cls() { flush(); return supported ? peak : null; },
    assertBudget(max = 0) {
      if (!Number.isFinite(max) || max < 0) throw new RangeError('CLS budget must be finite and nonnegative');
      if (!supported) throw new Error('Layout shift observation is unavailable');
      flush();
      if (peak > max) {
        const location = peakShift.sources.map((s: any) => s.selector).filter(Boolean).join(', ');
        throw new Error(`Observed CLS ${peak} exceeds budget ${max}${location ? `; shifted: ${location}` : ''}`, {cause: peakShift});
      }
    },
    disconnect() { flush(); observer?.disconnect(); },
  };
}

const loadingOutlets = new WeakMap<HTMLElement, { busy: any; }>();

/** Show a compiled route in an outlet owned by the SPA. Only the current request may commit. */
export function applySkeleton(outlet: HTMLElement, plan: import('./skeleton.ts').SkeletonPlan, {nonce}: {nonce?: string} = {}): {
  /** Atomically replace the current placeholder. Stale handles return false. */
  replace(...nodes: (Node | string)[]): boolean;
  /** Cancel, or release aria-busy after a framework has mounted its own DOM. */
  remove(): boolean;
} {
  if (plan?.status !== 'ready' || typeof plan.css !== 'string' || !Number.isSafeInteger(plan.parts) || plan.parts < 0) {
    throw new TypeError('applySkeleton needs a ready skeleton plan');
  }
  const doc = outlet.ownerDocument;
  const placeholder = doc.createElement('div');
  placeholder.setAttribute('aria-hidden', 'true');
  placeholder.inert = true;
  const shadow = placeholder.attachShadow({mode: 'open'});
  const style = doc.createElement('style');
  if (nonce !== undefined) style.nonce = nonce;
  style.textContent = plan.css;
  const canvas = doc.createElement('div');
  for (let i = 0; i < plan.parts; i++) canvas.append(doc.createElement('i'));
  shadow.append(style, canvas);

  const previous = loadingOutlets.get(outlet);
  const busy = previous ? previous.busy : outlet.getAttribute('aria-busy');
  const request = {busy};
  function release() {
    loadingOutlets.delete(outlet);
    if (outlet.getAttribute('aria-busy') === 'true') {
      if (busy === null) outlet.removeAttribute('aria-busy');
      else outlet.setAttribute('aria-busy', busy);
    }
  }
  loadingOutlets.set(outlet, request);
  if (outlet.getAttribute('aria-busy') !== 'true') outlet.setAttribute('aria-busy', 'true');
  // A custom element can begin or commit another navigation in attributeChangedCallback.
  if (loadingOutlets.get(outlet) === request) outlet.replaceChildren(placeholder);
  return {
    replace(...nodes) {
      if (loadingOutlets.get(outlet) !== request) return false;
      if (outlet.childNodes.length !== 1 || outlet.firstChild !== placeholder) {
        placeholder.remove();
        release();
        return false;
      }
      outlet.replaceChildren(...nodes);
      // Connected callbacks may have started a new navigation during replacement.
      if (loadingOutlets.get(outlet) === request) release();
      return true;
    },
    remove() {
      if (loadingOutlets.get(outlet) !== request) return false;
      placeholder.remove();
      release();
      return true;
    },
  };
}
