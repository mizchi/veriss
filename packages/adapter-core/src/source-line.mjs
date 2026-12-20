import { parseFragment } from 'parse5';
// The source line of a finding's box: adapters given sourceLines mark each element with data-veriss-src-line; the box path
// (name/0/… : html, body, then the component's elements) leads to it in the state's markup.
export const nodeAt = (html, path) => {
  if (!html || !path) return undefined;
  const steps = path.split('/').slice(2).map(Number);
  let node = parseFragment(html);
  for (const i of steps) { node = (node.childNodes ?? []).filter(c => c.tagName)[i]; if (!node) return undefined; }
  return node;
};
export const lineAt = (html, path) => { const line = nodeAt(html, path)?.attrs?.find(a => a.name === 'data-veriss-src-line')?.value; return line ? Number(line) : undefined; };
