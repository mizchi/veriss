import { parse } from 'parse5';
import postcss from 'postcss';
import type {InlineSVGReport, SVGRange} from './html.ts';
import { checkSvgBounds, requestedBounds } from './rules/svg-bounds.ts';
import type { HtmlNode } from './layout/types.ts';

const svgNS = 'http://www.w3.org/2000/svg';
const val = (n: HtmlNode, key: string) => n.attrs?.find((a: { name: string; value: string }) => a.name === key)?.value;
const hidden = (n: HtmlNode) => val(n, 'aria-hidden')?.trim().toLowerCase() === 'true';
const elements = (n: HtmlNode) => (n.childNodes ?? []).filter((c: HtmlNode) => c.tagName);
const flatText = (n: HtmlNode) =>
  (n.childNodes ?? []).every((c: HtmlNode) => c.nodeName === '#text' || c.nodeName === '#comment')
    ? n.childNodes!
        .map((c: HtmlNode) => c.value ?? '')
        .join('')
        .trim()
    : null;

function nameOf(root: HtmlNode, ids: Map<string, HtmlNode[]>) {
  const refs = (val(root, 'aria-labelledby') ?? '').trim().split(/\s+/).filter(Boolean);
  const resolved = refs.map((id: string) => ids.get(id)).filter(Boolean);
  if (resolved.length) {
    let named = false,
      uncertain = false;
    for (const targets of resolved) {
      const t = targets![0];
      if (
        targets!.length !== 1 ||
        !['span', 'div', 'p', 'title', 'desc', 'text'].includes(t.tagName!) ||
        val(t, 'role') ||
        val(t, 'aria-label') !== undefined ||
        val(t, 'aria-labelledby') !== undefined ||
        flatText(t) === null
      )
        uncertain = true;
      else if (flatText(t)) named = true;
    }
    if (named) return true;
    const fallback =
      val(root, 'aria-label')?.trim() || elements(root).some((n) => n.tagName === 'title' && flatText(n));
    return uncertain || fallback ? null : false;
  }
  if (val(root, 'aria-label')?.trim()) return true;
  const title = elements(root).find((n: HtmlNode) => n.tagName === 'title');
  if (title && flatText(title) === null) return null;
  return Boolean(title && flatText(title));
}

function checkSvgAccess(root: HtmlNode, ids: Map<string, HtmlNode[]>, ancestorHidden: boolean, note: (code: string, suffix: string, message: string, extra?: {}) => void) {
  const exposureUnknown = (n: HtmlNode) =>
    n.tagName === 'switch' ||
    n.attrs!.some((a: { name: string; value: string }) =>
      ['display', 'visibility', 'inert', 'requiredExtensions', 'systemLanguage'].includes(a.name),
    );
  if (exposureUnknown(root)) {
    note('U_A11Y_SVG_CONTENT', '', 'Conditional SVG exposure requires a browser.');
    return;
  }
  const decorative = ancestorHidden || hidden(root);
  if (!decorative) {
    const role = (val(root, 'role') ?? '').trim();
    const plainDecoration = (n: HtmlNode) =>
      ['g', 'path', 'circle', 'rect', 'ellipse', 'line', 'polyline', 'polygon'].includes(n.tagName!) &&
      !n.attrs!.some(
        (a: { name: string; value: string }) =>
          a.name === 'role' || a.name === 'tabindex' || a.name === 'focusable' || a.name.startsWith('aria-'),
      ) &&
      elements(n).every(plainDecoration);
    const presentational =
      ['none', 'presentation'].includes(role) &&
      !root.attrs!.some(
        (a: { name: string; value: string }) => a.name === 'tabindex' || a.name === 'focusable' || a.name.startsWith('aria-'),
      ) &&
      elements(root).every(plainDecoration);
    if (presentational) return;
    if (role && role !== 'img')
      note('U_A11Y_SVG_NAME', '', 'Only image semantics and explicitly hidden decorative SVGs are modeled.');
    else {
      const name = nameOf(root, ids);
      if (name === false)
        note(
          'E_A11Y_SVG_NAME',
          '',
          'Give the informative SVG a name using aria-labelledby, aria-label or a direct title, or mark a decorative SVG aria-hidden.',
        );
      if (name === null)
        note('U_A11Y_SVG_NAME', '', 'The accessible name refers to complex or ambiguous content.');
    }
  }
  function focus(n: HtmlNode, path: string, ariaHidden: boolean) {
    if (
      ['defs', 'metadata', 'title', 'desc', 'clipPath', 'mask', 'symbol', 'pattern', 'marker'].includes(
        n.tagName!,
      )
    )
      return;
    if (exposureUnknown(n)) {
      note('U_A11Y_SVG_CONTENT', path, 'Conditional SVG exposure requires a browser.');
      return;
    }
    ariaHidden ||= hidden(n);
    const tabindex = val(n, 'tabindex');
    if (ariaHidden) {
      if (tabindex !== undefined && !/^[+-]?\d+$/.test(tabindex.trim()))
        note('U_A11Y_SVG_HIDDEN_FOCUS', path, 'Invalid tabindex on hidden content.');
      else if (
        tabindex !== undefined ? Number(tabindex) >= 0 : n.tagName === 'a' && val(n, 'href') !== undefined
      )
        note(
          'E_A11Y_SVG_HIDDEN_FOCUS',
          path,
          'A sequential keyboard target is inside an aria-hidden SVG subtree.',
        );
      else if (n.tagName === 'foreignObject' || n.tagName === 'use' || val(n, 'focusable') === 'true')
        note(
          'U_A11Y_SVG_HIDDEN_FOCUS',
          path,
          'Cannot establish keyboard behavior of this hidden SVG descendant.',
        );
    }
    if (
      !ariaHidden &&
      n !== root &&
      (n.tagName === 'foreignObject' ||
        (n.tagName === 'a' && val(n, 'href') !== undefined) ||
        tabindex !== undefined)
    )
      note(
        'U_A11Y_SVG_CONTENT',
        path,
        'Interactive SVG descendants require their own accessibility semantics.',
      );
    elements(n).forEach((c: HtmlNode, i: number) => focus(c, path + '/' + c.tagName + '[' + (i + 1) + ']', ariaHidden));
  }
  focus(root, '', decorative);
}

// Properties in this set cannot change local SVG geometry, naming or keyboard exposure.
// Other author CSS requires a cascade for this contract. Keep the affected check Unknown.
const harmless = /^(?:box-sizing|margin(?:-.*)?|padding(?:-.*)?|font-family|background-color|color)$/;
function cssEffects(css: string) {
  let bounds = false,
    access = false;
  try {
    const sheet = postcss.parse(css);
    sheet.walkAtRules((r) => {
      if (!['media', 'supports', 'layer', 'container'].includes(r.name)) bounds = access = true;
    });
    sheet.walkDecls((d) => {
      const prop = d.prop.toLowerCase();
      const svgViewport =
        (d.parent as any)?.selector?.trim() === 'svg' &&
        (['width', 'height'].includes(prop) ||
          (prop === 'display' && ['block', 'inline', 'inline-block'].includes(d.value.trim())));
      const neutral = harmless.test(prop) || svgViewport;
      if (!neutral) bounds = true;
      const paintOnly =
        /^(?:fill(?:-.*)?|stroke(?:-.*)?|width|height|x|y|cx|cy|r|rx|ry|d|transform|opacity|filter|clip-path|overflow)$/;
      if ((!neutral && !paintOnly.test(prop)) || (d.parent as any)?.selector?.includes('::')) access = true;
    });
  } catch {
    bounds = access = true;
  }
  return { bounds, access };
}

/** Closed static HTML + author CSS. Coordinates are SVG user units before outer viewport clipping. */
export function analyzeInlineSVG(html: string, options: {bounds?: SVGRange; css?: string} = {}): InlineSVGReport {
  if (
    typeof html !== 'string' ||
    html.length > 1_000_000 ||
    !options ||
    typeof options !== 'object' ||
    Array.isArray(options) ||
    Object.keys(options).some((k) => !['bounds', 'css'].includes(k)) ||
    typeof (options.css ?? '') !== 'string'
  )
    throw TypeError('Invalid inline SVG input');
  const explicit = options.bounds === undefined ? null : requestedBounds(options.bounds);
  const doc = parse(html, { sourceCodeLocationInfo: true }),
    ids = new Map(),
    roots: any[] = [],
    styles = [options.css ?? ''];
  let dynamic = false,
    limit = false,
    count = 0;
  function scan(n: HtmlNode, depth: number, insideSvg: boolean, ancestorHidden: boolean, inactive: boolean) {
    if (limit) return;
    if (++count > 8192 || depth > 64) {
      limit = true;
      return;
    }
    const id = val(n, 'id');
    if (id) {
      if (!ids.has(id)) ids.set(id, []);
      ids.get(id).push(n);
    }
    if (n.tagName === 'style') styles.push(flatText(n) ?? '');
    if (val(n, 'style')) styles.push('x{' + val(n, 'style') + '}');
    if (
      [
        'script',
        'animate',
        'animateTransform',
        'animateMotion',
        'animateColor',
        'set',
        'discard',
        'base',
        'iframe',
      ].includes(n.tagName!) ||
      (n.tagName === 'link' && /(?:^|\s)stylesheet(?:\s|$)/i.test(val(n, 'rel') ?? '')) ||
      n.attrs?.some((a: any) => /^on/i.test(a.name))
    )
      dynamic = true;
    inactive ||=
      n.namespaceURI !== svgNS && (val(n, 'hidden') !== undefined || val(n, 'inert') !== undefined);
    if (n.namespaceURI === svgNS && n.tagName === 'svg' && !insideSvg) {
      roots.push({ node: n, ancestorHidden, inactive });
      insideSvg = true;
    }
    for (const child of elements(n)) scan(child, depth + 1, insideSvg, ancestorHidden || hidden(n), inactive);
  }
  scan(doc, 0, false, false, false);
  if (limit)
    return {
      status: 'unknown',
      checked: 0,
      diagnostics: [
        { code: 'U_SVG_LIMIT', severity: 'unknown', message: 'SVG document traversal limit exceeded.' },
      ],
    };
  const effects = cssEffects(styles.join('\n')),
    diagnostics: any[] = [];
  roots.forEach(({ node, ancestorHidden, inactive }, i) => {
    const base = 'svg[' + (i + 1) + ']';
    function note(code: string, suffix: string, message: string, extra = {}) {
      diagnostics.push({
        code,
        severity: code.startsWith('U_') ? 'unknown' : 'error',
        path: base + suffix,
        ...(val(node, 'id') ? { box: '#' + val(node, 'id') } : {}),
        message,
        ...extra,
      });
    }
    if (dynamic || effects.bounds)
      note('U_SVG_BOUNDS', '', 'External, dynamic or unmodeled CSS paint and geometry.');
    else checkSvgBounds(node, explicit, ids, note);
    if (dynamic || effects.access)
      note('U_A11Y_SVG_NAME', '', 'External or dynamic content may change naming, exposure or focus.');
    else if (!inactive) checkSvgAccess(node, ids, ancestorHidden, note);
  });
  const status = diagnostics.some((d) => d.severity === 'unknown')
    ? 'unknown'
    : diagnostics.length
      ? 'violated'
      : 'verified';
  return { status, checked: roots.length, diagnostics };
}
