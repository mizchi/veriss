import {alphabet, words} from './skeleton-vocabulary.mjs';

function invalid() { throw new TypeError('Invalid packed skeleton'); }

function expand(text, dictionary) {
  if (typeof text !== 'string') invalid();
  return text.replace(/~([\s\S]?)|[A-Za-z]/g, (token, literal) => {
    if (literal !== undefined) return literal || invalid();
    return dictionary[alphabet.indexOf(token)] ?? invalid();
  });
}

/** Synchronously restore the CSS and part count before the SPA's first paint. */
export function unpackSkeleton(packed) {
  if (!Array.isArray(packed)) invalid();
  const [version, parts, data, ...aliases] = packed;
  if (!Number.isSafeInteger(parts) || parts < 0 || typeof data !== 'string') invalid();
  if (version === 0 && !aliases.length) return {status: 'ready', parts, css: data};
  if (version !== 1 || aliases.length > alphabet.length - words.length) invalid();
  const dictionary = words.concat(aliases.map(alias => expand(alias, words)));
  return {status: 'ready', parts, css: expand(data, dictionary)};
}
