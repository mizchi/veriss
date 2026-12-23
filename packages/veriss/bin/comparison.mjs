import {readFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {diffLayout} from '../dist/diff.mjs';

// Resolve every input relative to its manifest, including ordered CSS files.
export function readComparison(file) {
  const directory = dirname(resolve(file));
  const read = path => readFileSync(resolve(directory, path), 'utf8');
  const input = JSON.parse(readFileSync(file, 'utf8'));
  const sheets = paths => (Array.isArray(paths) ? paths : [paths]).map(read).join('\n');
  const html = read(input.html), before = sheets(input.before), after = sheets(input.after);
  const boxes = typeof input.boxes === 'string' ? JSON.parse(read(input.boxes)) : input.boxes;
  const options = {before, targets:input.targets, viewport:input.viewport, boxes};
  const compare = css => diffLayout(html, {...options, after:css});
  return {html, before, after, report:compare(after), candidates:(input.candidates ?? []).map(candidate => {
    const css = sheets(candidate.css);
    return {name:candidate.name, css, report:compare(css)};
  })};
}
