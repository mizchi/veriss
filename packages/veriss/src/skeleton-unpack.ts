import {alphabet, words} from './skeleton-vocabulary.ts';
import type {SkeletonPlan} from './skeleton.ts';


function invalid() { throw new TypeError('Invalid packed skeleton'); }

function expand(text: string, dictionary: string[]) {
  if (typeof text !== 'string') invalid();
  return text.replace(/~([\s\S]?)|[A-Za-z]/g, (token, literal) => {
    if (literal !== undefined) return literal || invalid();
    return dictionary[alphabet.indexOf(token)] ?? invalid();
  });
}

/** Synchronously restore the CSS and part count before the SPA's first paint. */
export function unpackSkeleton(packed: unknown): SkeletonPlan {
  if (!Array.isArray(packed)) invalid();
  const [version, parts, data, ...aliases] = packed as any[];
  if (!Number.isSafeInteger(parts) || parts < 0 || typeof data !== 'string') invalid();
  if (version === 0 && !aliases.length) return {status: 'ready', parts, css: data};
  if (version !== 1 || aliases.length > alphabet.length - words.length) invalid();
  const dictionary = words.concat(aliases.map(alias => expand(alias, words)));
  return {status: 'ready', parts, css: expand(data, dictionary)};
}
