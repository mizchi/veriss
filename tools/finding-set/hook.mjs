// Module hook for register.mjs (node --test), and the same wrapper for Vitest (packages/veriss/vite.config.ts), whose
// modules Vite transforms before Node's hooks could see them.
import {wrapEngine, isEngine} from './wrap.mjs';

export async function load(url, context, nextLoad) {
  const result = await nextLoad(url, context);
  return isEngine(url) ? {...result, source: wrapEngine(String(result.source))} : result;
}
