// lines: N on dynamic text bounded by a length (max-length, chars): the text may wrap (overflow-wrap: anywhere), and
// every string of the domain must take at most N lines. For each width of the box's content, one of:
//
// - proven: every string takes at most N lines. Lines are set greedily (no text-wrap: balance or pretty), so each line
//   ends because what follows it did not fit: a line, its break (a space, if any) and the start of the next line hold
//   more than the c characters any string of c characters fits in (the domain's width bounds). So two consecutive lines
//   hold at least c + 1 characters with their break, and k lines take at least ⌊k/2⌋(c + 1) + (k mod 2) characters.
//   Where that is above max-length for k = N + 1, no string reaches N + 1 lines.
// - violated: a string of the domain takes more than N lines (an exact line count from the font file). The strings
//   tried: the widest character repeated, and words of 1 and c − 1 of it alternating with spaces (a line of one
//   character, then a word that did not fit beside it: the most a greedy line can waste).
// - otherwise Unknown: the bound is not tight there.
//
// The box's height is then at most N lines (an upper bound, intrinsicBlockUpperBound): the engine decides it only
// where a min-height holds N lines.

const pick = (profile, width) => { let value; for (const e of profile) if (width >= e.atLeastInlineSize) value = e; return value; };

/**
 * @returns {object | {unmeasurable: string} | null} the box contract, or null where lines: N does not apply
 */
export function linesBoundContract({ font, characters, maxLength, lines, lang }, textMetrics) {
  const domain = textMetrics.resolveBoxes({ x: { text: { font, characters, maxLength, ...(lang ? { lang } : {}) }, wrap: 'nowrap' } }).x;
  const { bounds, widest } = domain.textMetrics;
  const maxLines = c => { let k = 1; while (Math.floor((k + 1) / 2) * (c + 1) + ((k + 1) % 2) <= maxLength) k++; return k; };
  let c = 1; while (c < maxLength && maxLines(c) > lines) c++;
  const provenFrom = bounds[Math.min(c, bounds.length - 1)];
  // The witnesses: each string's exact line profile.
  const texts = new Set([widest.repeat(maxLength)]);
  if (characters.includes(' ')) for (let cc = 2; cc <= Math.min(maxLength, 128); cc++) {
    const words = []; for (let i = 0; words.join(' ').length < maxLength; i++) words.push(widest.repeat(i % 2 ? cc - 1 : 1));
    texts.add(words.join(' ').slice(0, maxLength).trimEnd());
  }
  const profiles = [...texts].map(text => ({ text, profile: textMetrics.resolveBoxes({ x: { text: { font, content: text, ...(lang ? { lang } : {}) }, wrap: 'anywhere' } }).x.intrinsicBlockSize }));
  const cuts = [...new Set([0, provenFrom, ...profiles.flatMap(p => p.profile.map(e => e.atLeastInlineSize))])].sort((a, b) => a - b);
  const entries = [];
  for (const at of cuts) {
    let entry;
    for (const { text, profile } of profiles) {
      const e = pick(profile, at);
      // Narrower than the string's one-character minimum: every character on its own line (and overflowing).
      const taken = e ? (e.blockSize === null ? null : Math.round(e.blockSize / font.lineHeight)) : text.length;
      if (taken !== null && taken > lines) { entry = { atLeastInlineSize: at, blockSize: null, exceeds: { lines: taken, text } }; break; }
    }
    entry ??= at >= provenFrom ? { atLeastInlineSize: at, blockSize: lines * font.lineHeight } : { atLeastInlineSize: at, blockSize: null };
    const last = entries.at(-1);
    if (last && last.blockSize === entry.blockSize && JSON.stringify(last.exceeds) === JSON.stringify(entry.exceeds)) continue;
    entries.push(entry);
  }
  return { minInlineSize: bounds[1], maxInlineSize: bounds[maxLength], font: domain.font, intrinsicBlockSize: entries, intrinsicBlockUpperBound: true,
    textMetrics: { ...domain.textMetrics, linesBound: { lines, provenFrom, fits: Math.min(c, bounds.length - 1) } } };
}
