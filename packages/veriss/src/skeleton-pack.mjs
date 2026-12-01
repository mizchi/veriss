import {alphabet, words} from './skeleton-vocabulary.mjs';

const tokenFor = new Map(words.map((word, i) => [word, alphabet[i]]));
const escapeRegex = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const pattern = new RegExp([...words].sort((a, b) => b.length - a.length).map(escapeRegex).join('|') + '|[A-Za-z~]', 'g');
const encode = css => css.replace(pattern, word => tokenFor.get(word) ?? '~' + word);
const bytes = value => new TextEncoder().encode(JSON.stringify(value)).length;

// Repeated rule sequences, declaration blocks, declarations and calc() values are candidates for route-local
// aliases. Store each alias in fixed tokens; aliases cannot refer to one another.
function addAliases(css, record) {
  if (record[2].includes('~')) return; // keep escaped literals indivisible
  const counts = new Map();
  const rules = /(?:(?:i:nth-child\(\d+\)|div)\{[^{}]+\})+/g;
  for (const pattern of [rules, /\{[^{}]+\}/g, /(?:height|width|top|left):[^;{}]+/g, /calc\([^(){}]+\)/g]) {
    for (const [value] of css.matchAll(pattern)) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  const candidates = [];
  for (const [value, count] of counts) {
    if (count < 2) continue;
    const token = encode(value);
    const saving = (token.length - 1) * count - (token.length + 3);
    if (saving > 0) candidates.push({token, saving});
  }
  candidates.sort((a, b) => b.saving - a.saving);
  for (const {token} of candidates) {
    const index = words.length + record.length - 3;
    if (index === alphabet.length) break;
    const shorter = record[2].replaceAll(token, alphabet[index]);
    if (record[2].length - shorter.length > JSON.stringify(token).length + 1) {
      record[2] = shorter;
      record.push(token);
    }
  }
}

/** Build a lossless, JSON-serializable transport record. The literal form caps its size. */
export function packSkeleton(plan) {
  if (plan?.status !== 'ready' || typeof plan.css !== 'string' || !Number.isSafeInteger(plan.parts) || plan.parts < 0) {
    throw new TypeError('packSkeleton needs a ready skeleton plan');
  }
  const literal = [0, plan.parts, plan.css];
  const packed = [1, plan.parts, encode(plan.css)];
  addAliases(plan.css, packed);
  return bytes(packed) < bytes(literal) ? packed : literal;
}
