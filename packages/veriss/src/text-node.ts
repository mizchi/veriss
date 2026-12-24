// Node entry: loads the mizchi/font FFI (MoonBit -> JS, build-time only) and
// font files, then returns `createTextMetrics`. Never part of app runtime.
import {readFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {createTextMetrics} from './text.ts';
import type {TextMetrics, TextShaper} from './text.ts';
export type * from './text.ts';


export {createTextMetrics, upperBound, layoutAllowance} from './text.ts';

// CSS_TEXT_METRICS_JS selects another FFI build.
export const textMetricsPath: string = process.env.CSS_TEXT_METRICS_JS ?? fileURLToPath(new URL('../text-metrics/_build/js/release/build/font_ffi/font_ffi.js', import.meta.url));

export async function loadShaper(path: string = textMetricsPath): Promise<TextShaper> {
  if (!existsSync(path)) throw new Error(`Text metrics FFI is not built: run "just css-text-build" (${path})`);
  const ffi = await import(path);
  return {
    load: data => ffi.load_font(data instanceof Uint8Array ? data : new Uint8Array(data)),
    info: handle => JSON.parse(ffi.font_info(handle)),
    shape: (handle, text, size, axes, language = 'und', ligatures = true) => JSON.parse(ffi.shape(handle, text, size, JSON.stringify(axes ?? {}), language, ligatures)),
  };
}

/**
 * @param {{fonts: Record<string, {file?: string, data?: Uint8Array, weight?: number}>, limits?: object}} options
 */
export async function loadTextMetrics({fonts, limits}: { fonts: Record<string, { file?: string; data?: Uint8Array; weight?: number }>; limits?: { characters?: number; maxLength?: number } }): Promise<TextMetrics> {
  const shaper = await loadShaper(), entries: Record<string, any> = {};
  for (const [family, entry] of Object.entries(fonts ?? {})) {
    const data = entry.data ?? new Uint8Array(await readFile(entry.file!));
    entries[family] = {...entry, data, sha256: createHash('sha256').update(data).digest('hex')};
  }
  return createTextMetrics({fonts: entries, shaper, limits});
}
