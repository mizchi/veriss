// User units are kept in thousandths. The supported decimals, sums, and half stroke
// widths remain exactly representable even at the document's maximum nesting depth.
import { parseColor } from '../color/index.ts';
import type { HtmlNode } from '../layout/types.ts';

const scalar = /^[-+]?(?:\d{1,7}(?:\.\d{0,3})?|\.\d{1,3})$/;
function units(value: string) {
  if (!scalar.test(value ?? ''))
    throw Error('expected a finite SVG user-unit length with at most three fractional digits');
  const [whole, fraction = ''] = value.replace(/^[-+]/, '').split('.');
  return (value.startsWith('-') ? -1 : 1) * (Number(whole) * 1000 + Number(fraction.padEnd(3, '0')));
}
function numbers(value: string) {
  const source = value.trim();
  if (!source || /^,|,$|,\s*,/.test(source)) throw Error('invalid SVG number list');
  return source.split(/\s*,\s*|\s+/).map(units);
}
const attr = (node: HtmlNode) => Object.fromEntries(node.attrs!.map((a: { name: string; value: string }) => [a.name, a.value]));
const box = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });
const inside = (a: { x: number; y: number; width: number; height: number; conservative?: boolean }, b: { x: number; y: number; width: number; height: number }) =>
  a.x >= b.x && a.y >= b.y && a.x + a.width <= b.x + b.width && a.y + a.height <= b.y + b.height;
const publicBox = (b: any) => Object.fromEntries(['x', 'y', 'width', 'height'].map((k) => [k, b[k] / 1000]));
export function requestedBounds(rect: any): { x: number; y: number; width: number; height: number; } {
  if (
    !rect ||
    ['x', 'y', 'width', 'height'].some((k) => typeof rect[k] !== 'number' || !scalar.test(String(rect[k]))) ||
    rect.width <= 0 ||
    rect.height <= 0
  )
    throw TypeError('SVG bounds require numeric x, y and positive width, height in supported user units');
  return box(...(['x', 'y', 'width', 'height'].map((k) => units(String(rect[k]))) as [any, any, any, any]));
}
function fromViewBox(value: string | null | undefined) {
  const n = numbers(value ?? '');
  if (n.length !== 4 || n[2] <= 0 || n[3] <= 0) throw Error('expected a positive viewBox or explicit bounds');
  return box(...(n as [any, any, any, any]));
}
function translate(value: string) {
  const m = /^translate\(\s*([^()]+?)\s*\)$/.exec(value);
  if (!m) throw Error('only literal translate transforms are modeled');
  const n = numbers(m[1]);
  if (n.length > 2) throw Error('invalid translate');
  return [n[0], n[1] ?? 0];
}
function rectangle(a: { [k: string]: string; }, dx: number, dy: number) {
  return box(dx + units(a.x ?? '0'), dy + units(a.y ?? '0'), units(a.width ?? '0'), units(a.height ?? '0'));
}
const paintKeys = ['fill', 'stroke', 'stroke-width', 'stroke-linecap'];
const geometryKeys: Record<string, any> = {
  svg: ['width', 'height', 'viewBox', 'preserveAspectRatio', 'xmlns', 'overflow', 'version'],
  g: [],
  a: ['href', 'target'],
  rect: ['x', 'y', 'width', 'height'],
  circle: ['cx', 'cy', 'r'],
  ellipse: ['cx', 'cy', 'rx', 'ry'],
  line: ['x1', 'y1', 'x2', 'y2'],
  path: ['d'],
};
const metadata = (key: string) => /^(?:id|class|role|tabindex|focusable|lang|aria-[\w-]+|data-[\w-]+)$/.test(key);
function checkAttrs(tag: string, a: { [k: string]: string; }) {
  if (!Object.hasOwn(geometryKeys, tag)) throw Error('unsupported SVG element: ' + tag);
  for (const key of Object.keys(a)) {
    if (
      !metadata(key) &&
      !paintKeys.includes(key) &&
      !geometryKeys[tag].includes(key) &&
      !['transform', 'clip-path'].includes(key)
    )
      throw Error('unsupported SVG paint or geometry attribute: ' + key);
  }
}
function paints(value: string) {
  if (value === 'none') return false;
  const color = parseColor(value);
  if (!color) throw Error('unsupported paint: ' + value);
  return color.a > 0;
}
// A Bézier is inside its control hull. A hull outside the target does not prove
// an escaping curve. Keep that direction Unknown, including for degenerate paths.
function pathHull(d: string, dx: number, dy: number) {
  if (!d || d.length > 32768) throw Error('empty or oversized path');
  const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)|[^\s,]/g) ?? [];
  if (!/^[Mm]$/.test(tokens[0]!)) throw Error('path must start with a move');
  let x = 0,
    y = 0,
    startX = 0,
    startY = 0,
    command,
    subpaths = 0,
    curved = false,
    closed = false;
  const points = [],
    vertices: number[][] = [];
  for (let i = 0; i < tokens.length; ) {
    if (/^[a-z]$/i.test(tokens[i])) command = tokens[i++];
    if (!command) throw Error('missing path command');
    const op: string = command.toUpperCase(),
      relative: boolean = op !== command;
    if (op === 'Z') {
      x = startX;
      y = startY;
      command = null;
      closed = true;
      continue;
    }
    if (closed && op !== 'M') throw Error('unsupported drawing after closepath');
    const count = ({ M: 2, L: 2, H: 1, V: 1, Q: 4, C: 6 } as Record<string, any>)[op];
    if (!count || i + count > tokens.length) throw Error('unsupported or incomplete path command');
    const values = tokens.slice(i, i + count).map(units);
    i += count;
    if (op === 'H') {
      x = (relative ? x : 0) + values[0];
      points.push([x, y]);
    } else if (op === 'V') {
      y = (relative ? y : 0) + values[0];
      points.push([x, y]);
    } else {
      for (let j = 0; j < count; j += 2)
        points.push([(relative ? x : 0) + values[j], (relative ? y : 0) + values[j + 1]]);
      [x, y] = points.at(-1)!;
    }
    if (op === 'M') {
      startX = x;
      startY = y;
      subpaths++;
      closed = false;
      command = relative ? 'l' : 'L';
    }
    if (op === 'Q' || op === 'C') curved = true;
    vertices.push([x, y]);
  }
  // Exact extents for a non-degenerate triangle or axis-aligned rectangle. For
  // general paths, cancellation and control points can overestimate the ink.
  const xs = points.map((p) => p[0]),
    ys = points.map((p) => p[1]);
  const minX = Math.min(...xs),
    maxX = Math.max(...xs),
    minY = Math.min(...ys),
    maxY = Math.max(...ys);
  if (vertices.length > 1 && vertices.at(-1)![0] === vertices[0][0] && vertices.at(-1)![1] === vertices[0][1])
    vertices.pop();
  const distinct = new Set(vertices.map((p) => p.join(','))).size;
  const triangle =
    vertices.length === 3 &&
    (() => {
      const [[a, b], [c, d], [e, f]] = vertices;
      return BigInt(c - a) * BigInt(f - b) !== BigInt(d - b) * BigInt(e - a);
    })();
  const rectangle =
    vertices.length === 4 &&
    distinct === 4 &&
    vertices.every(([x, y], i) => {
      const [nx, ny] = vertices[(i + 1) % 4];
      return (x === minX || x === maxX) && (y === minY || y === maxY) && (x === nx || y === ny);
    });
  return {
    ...box(dx + minX, dy + minY, maxX - minX, maxY - minY),
    conservative: curved || subpaths !== 1 || !(triangle || rectangle),
  };
}
function shape(tag: string, a: { [k: string]: string; }, paint: any, dx: number, dy: number) {
  const fill = paints(paint.fill),
    stroke = paints(paint.stroke);
  const width = units(paint['stroke-width']);
  if (width < 0) throw Error('negative stroke width');
  const pad = stroke ? width / 2 : 0;
  if (!fill && !pad) return null;
  const at = (key: string) => units(a[key] ?? '0');
  let b;
  if (tag === 'rect') b = rectangle(a, dx, dy);
  else if (tag === 'circle' || tag === 'ellipse') {
    const rx = at(tag === 'circle' ? 'r' : 'rx'),
      ry = at(tag === 'circle' ? 'r' : 'ry');
    if (tag === 'ellipse' && (!Object.hasOwn(a, 'rx') || !Object.hasOwn(a, 'ry')))
      throw Error('implicit ellipse radius');
    b = box(dx + at('cx') - rx, dy + at('cy') - ry, 2 * rx, 2 * ry);
  } else if (tag === 'line') {
    if (!pad) return null;
    const x = at('x1'),
      y = at('y1'),
      w = at('x2') - x,
      h = at('y2') - y;
    const cap = paint['stroke-linecap'];
    let px = pad,
      py = pad;
    if (cap === 'butt' && (!w || !h)) {
      if (!w && !h) return null;
      if (!w) py = 0;
      else px = 0;
    } else if (cap !== 'round') throw Error('unsupported line cap or diagonal butt stroke');
    return box(
      dx + Math.min(x, x + w) - px,
      dy + Math.min(y, y + h) - py,
      Math.abs(w) + 2 * px,
      Math.abs(h) + 2 * py,
    );
  } else {
    if (pad) throw Error('stroked path joins are not modeled');
    return pathHull(a.d, dx, dy);
  }
  if (b.width < 0 || b.height < 0) throw Error('negative shape dimension');
  if (!b.width || !b.height) return null;
  return box(b.x - pad, b.y - pad, b.width + 2 * pad, b.height + 2 * pad);
}
function clipRectangle(value: string, ids: Map<string, HtmlNode[]>, dx: number, dy: number) {
  const id = /^url\(#([\w-]+)\)$/.exec(value)?.[1];
  const defs = ids.get(id!);
  if (defs?.length !== 1 || defs[0].tagName !== 'clipPath') throw Error('unresolved local clipPath');
  const clip = defs[0],
    ca = attr(clip),
    children = clip.childNodes!.filter((n: HtmlNode) => n.tagName);
  if (
    Object.keys(ca).some((k) => !['id', 'clipPathUnits'].includes(k)) ||
    (ca.clipPathUnits ?? 'userSpaceOnUse') !== 'userSpaceOnUse' ||
    children.length !== 1 ||
    children[0].tagName !== 'rect'
  )
    throw Error('expected a single user-space clip rectangle');
  const a = attr(children[0]);
  if (Object.keys(a).some((k) => !['x', 'y', 'width', 'height'].includes(k)))
    throw Error('unsupported clip rectangle');
  const b = rectangle(a, dx, dy);
  if (b.width <= 0 || b.height <= 0) throw Error('non-positive clip rectangle');
  return b;
}
export function checkSvgBounds(root: HtmlNode, explicit: { x: number; y: number; width: number; height: number; } | null, ids: Map<any, any>, note: (code: string, suffix: string, message: string, extra?: {}) => void): void {
  let bounds: any;
  try {
    bounds = explicit ?? fromViewBox(attr(root).viewBox);
  } catch (e: any) {
    note('U_SVG_BOUNDS', '', e.message);
    return;
  }
  function visit(n: HtmlNode, path: string, dx: number, dy: number, paint: any) {
    if (['title', 'desc', 'defs', 'metadata'].includes(n.tagName!)) return;
    try {
      const a = attr(n),
        tag = n.tagName;
      checkAttrs(tag!, a);
      if (n !== root && tag === 'svg') throw Error('nested SVG viewport');
      if (a.transform) {
        if (n === root) throw Error('root transforms use an outer coordinate system');
        const [x, y] = translate(a.transform);
        dx += x;
        dy += y;
      }
      if (a['clip-path']) {
        if (inside(clipRectangle(a['clip-path'], ids, dx, dy), bounds)) {
          const ordinary = (node: HtmlNode) =>
            [
              'g',
              'a',
              'rect',
              'circle',
              'ellipse',
              'line',
              'polygon',
              'polyline',
              'path',
              'title',
              'desc',
            ].includes(node.tagName!) && node.childNodes!.filter((c: HtmlNode) => c.tagName).every(ordinary);
          if (!ordinary(n)) throw Error('unmodeled content under a clip');
          return;
        }
        throw Error('clip is not wholly within the requested bounds');
      }
      const next = { ...paint };
      for (const key of paintKeys) if (Object.hasOwn(a, key)) next[key] = a[key];
      if (['svg', 'g', 'a'].includes(tag!)) {
        let index = 0;
        for (const c of n.childNodes!)
          if (c.tagName) visit(c, path + '/' + c.tagName + '[' + ++index + ']', dx, dy, next);
        return;
      }
      if (n.childNodes!.some((c) => c.tagName && !['title', 'desc'].includes(c.tagName)))
        throw Error('unsupported shape child');
      const actual: any = shape(tag!, a, next, dx, dy);
      if (actual && !inside(actual, bounds)) {
        if (actual.conservative) throw Error('path control hull crosses the bounds');
        note('E_SVG_BOUNDS', path, 'Painted geometry exceeds the requested SVG user-space bounds.', {
          bounds: publicBox(bounds),
          actual: publicBox(actual),
        });
      }
    } catch (e: any) {
      note('U_SVG_BOUNDS', path, e.message);
    }
  }
  visit(root, '', 0, 0, { fill: '#000', stroke: 'none', 'stroke-width': '1', 'stroke-linecap': 'butt' });
}
