// veriss over a compiled layout (render.ts): the sheet's CSS and its element tree with the given slot text, analysed as a
// page at every viewport width in the range, with the text contracts the slots declare. The layout itself is the Lean
// oracle's (ADR-0025); this is what veriss adds on top: whether the text fits where the contracts say it must.
import { analyzeHTML } from '../../packages/veriss/src/html.mjs';
import { loadTextMetrics } from '../../packages/veriss/src/text-node.mjs';
import { render, type Sheet } from './render.ts';

export interface CheckOptions {
  /** The viewport widths to check, and the page height. */
  readonly viewport: { readonly min: number; readonly max: number; readonly height?: number };
  /** Font files by CSS family, for the text contracts (veriss's `fonts`). */
  readonly fonts?: Readonly<Record<string, { readonly file: string }>>;
  /** The text in each slot; a slot whose contract fixes `content` gets that string when it is left out. */
  readonly slots?: Readonly<Record<string, string>>;
}

const escape = (s: string) => s.replace(/[&<>"]/g, c => `&${{ '&': 'amp', '<': 'lt', '>': 'gt', '"': 'quot' }[c]};`);
const h = (type: string, props: Record<string, unknown>, ...children: unknown[]) => `<${type} class="${props.class}">${children.join('')}</${type}>`;

/** The page is the root at the full viewport width (html and body are a single minmax(0, 1fr) column with no margin). */
export async function check(sheet: Sheet, { viewport, fonts = {}, slots = {} }: CheckOptions) {
  const metrics = await loadTextMetrics({ fonts });
  const fixed = Object.fromEntries(sheet.texts.flatMap(({ name, text }) => ('content' in text ? [[name, text.content]] : [])));
  // A slot whose contract fixes its string is checked with that string: other text there would be checked against a
  // contract it does not meet.
  for (const [name, s] of Object.entries(fixed)) if (name in slots && slots[name] !== s) throw new Error(`slot ${JSON.stringify(name)} fixes its text to ${JSON.stringify(s)}, not ${JSON.stringify(slots[name])}`);
  const text = Object.fromEntries(Object.entries({ ...fixed, ...slots }).map(([k, v]) => [k, escape(v)]));
  const html = `<html lang="en"><body>${render(sheet, h, text)}</body></html>`;
  const css = `html,body{margin:0;display:grid;grid-template-columns:minmax(0,1fr);align-content:start}${sheet.css}`;
  const height = viewport.height ?? 800;
  return analyzeHTML(html, metrics.resolveOptions({ name: sheet.className, css, boxes: sheet.boxes,
    viewport: { min: viewport.min, max: viewport.max, height: { min: height, max: height } } }));
}

