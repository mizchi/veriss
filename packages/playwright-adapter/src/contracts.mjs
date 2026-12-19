// App-specific conditions checked on the page as it stands (after the caller's interaction): containment, overlap,
// clickability, horizontal scroll. Unlike analyzePage these are observations at the current viewport, scroll position
// and DOM state, not a static result over a viewport range: a pass here is never `verified`.
// Every contract is read in one page.evaluate (one task, so all of one moment). Nothing is clicked, scrolled, focused or
// hovered: hit testing is document.elementFromPoint, which changes no state.

const roles = {contains: ['parent', 'child'], noOverlap: ['a', 'b'], clickable: ['target'], noHorizontalScroll: ['target']};
const make = (kind, ...targets) => {
  if (targets.some(t => typeof t !== 'string' && typeof t?.elementHandles !== 'function'))
    throw new TypeError(`${kind}: a target is a CSS selector string or a Playwright Locator`);
  return {kind, ...Object.fromEntries(roles[kind].map((role, i) => [role, targets[i]]))};
};

/** The child's border box lies inside the parent's content box. */
export const contains = (parent, child) => make('contains', parent, child);
/** The two border boxes share no area (touching edges is no overlap). */
export const noOverlap = (a, b) => make('noOverlap', a, b);
/** The target is visible and enabled, and at the current scroll position its centre hits it (or a descendant). */
export const clickable = target => make('clickable', target);
/** scrollWidth − clientWidth is 0. On html (the scrolling element) it is the page's, apart from children that scroll. */
export const noHorizontalScroll = target => make('noHorizontalScroll', target);

/** Checks each contract on the page as it stands now; see index.d.mts for the report. */
export async function checkContracts(page, contracts) {
  if (!Array.isArray(contracts) || !contracts.length) throw new TypeError('checkContracts needs a non-empty array of contracts');
  for (const c of contracts) if (!roles[c?.kind]) throw new TypeError('checkContracts takes contracts made by contains, noOverlap, clickable or noHorizontalScroll');
  // A Locator is resolved to its elements here (it may pierce shadow roots, which querySelectorAll does not); a
  // selector string is resolved in the page. Handles are passed into the one evaluate and disposed of after.
  const handles = [];
  const resolve = async target => {
    if (typeof target === 'string') return {selector: target, description: target};
    const description = String(target);
    const found = await target.elementHandles();
    handles.push(...found);
    if (found.length !== 1) return {description, problem: found.length ? 'ambiguous' : 'missing', matches: found.length};
    // Rects and hit testing are of one document: an element in a frame is in another one.
    if (typeof page.mainFrame === 'function' && typeof found[0].ownerFrame === 'function' && await found[0].ownerFrame() !== page.mainFrame())
      return {description, problem: 'other-frame'};
    return {description, handle: found[0]};
  };
  try {
    const resolved = [];
    for (const c of contracts) {
      const targets = {};
      for (const role of roles[c.kind]) targets[role] = await resolve(c[role]);
      resolved.push({kind: c.kind, targets});
    }
    return await page.evaluate(observe, resolved);
  } finally {
    await Promise.all(handles.map(h => h.dispose()));
  }
}

// Runs in the page (serialized by page.evaluate): it may use nothing from this module.
function observe(contracts) {
  const doc = document, root = doc.documentElement;
  // Layout units are 1/64px (Chromium, WebKit) or 1/60px (Firefox); a difference below this is float noise.
  const EPSILON = 0.005;
  const round = v => Math.round(v * 1000) / 1000;
  const clean = v => (Math.abs(v) < EPSILON ? 0 : round(v));
  const rect = r => ({left: round(r.left), top: round(r.top), right: round(r.right), bottom: round(r.bottom), width: round(r.width), height: round(r.height)});
  const label = e => `${e.localName}${e.id ? `#${e.id}` : ''}${[...(e.classList ?? [])].map(c => `.${c}`).join('')}`;
  const parentOf = e => (e.parentNode instanceof ShadowRoot ? e.parentNode.host : e.parentElement);
  const within = (e, target) => { for (let n = e; n; n = parentOf(n)) if (n === target) return true; return false; };
  const hasBox = e => e.getClientRects().length > 0;
  // A transform the client rect only bounds (rotation, skew, 3D) on the element or an ancestor. For contains, a
  // scale too: the borders and padding read from the computed style are not scaled.
  function transformed(e, allowScale) {
    for (let n = e; n; n = parentOf(n)) {
      const cs = getComputedStyle(n);
      if (cs.rotate && cs.rotate !== 'none') return n;
      if (!allowScale && ((cs.scale && cs.scale !== 'none') || (cs.zoom && !['1', 'normal'].includes(cs.zoom)))) return n;
      if (cs.transform && cs.transform !== 'none') {
        const m = /^matrix\(([^)]*)\)$/.exec(cs.transform);
        if (!m) return n;
        const [a, b, c, d] = m[1].split(',').map(Number);
        if (b || c || (!allowScale && (a !== 1 || d !== 1))) return n;
      }
    }
    return null;
  }
  function find(target) {
    if (target.problem) return {problem: {code: target.problem, ...(target.matches !== undefined ? {matches: target.matches} : {})}};
    if (target.handle) return target.handle.isConnected ? {el: target.handle} : {problem: {code: 'missing', matches: 0}};
    let found;
    try { found = doc.querySelectorAll(target.selector); } catch { return {problem: {code: 'invalid-selector'}}; }
    if (found.length !== 1) return {problem: {code: found.length ? 'ambiguous' : 'missing', matches: found.length}};
    return {el: found[0]};
  }

  const checks = {
    contains({parent, child}, problems) {
      for (const [role, e] of [['parent', parent], ['child', child]]) if (!hasBox(e)) problems.push({target: role, code: 'no-box'});
      if (hasBox(parent) && getComputedStyle(parent).display === 'inline') problems.push({target: 'parent', code: 'inline'});
      for (const [role, e] of [['parent', parent], ['child', child]]) {
        const by = transformed(e, false);
        if (by) problems.push({target: role, code: 'transformed', element: label(by)});
      }
      if (problems.length) return null;
      const cs = getComputedStyle(parent), px = name => parseFloat(cs[name]) || 0;
      const p = parent.getBoundingClientRect(), c = child.getBoundingClientRect();
      // A scrollbar sits between the padding box and the border. The root's (and a body whose overflow goes to the
      // viewport) is the viewport's, outside the root's box.
      const toViewport = parent === root || (parent === doc.body && getComputedStyle(root).overflow === 'visible');
      const scrolls = v => ['auto', 'scroll'].includes(v) && !toViewport;
      const barY = scrolls(cs.overflowY) ? Math.max(0, Math.round(p.width - px('borderLeftWidth') - px('borderRightWidth') - parent.clientWidth)) : 0;
      const barX = scrolls(cs.overflowX) ? Math.max(0, Math.round(p.height - px('borderTopWidth') - px('borderBottomWidth') - parent.clientHeight)) : 0;
      const rtl = cs.direction === 'rtl';
      const left = p.left + px('borderLeftWidth') + px('paddingLeft') + (rtl ? barY : 0);
      const right = p.right - px('borderRightWidth') - px('paddingRight') - (rtl ? 0 : barY);
      const top = p.top + px('borderTopWidth') + px('paddingTop');
      const bottom = p.bottom - px('borderBottomWidth') - px('paddingBottom') - barX;
      const overflow = {top: clean(Math.max(0, top - c.top)), right: clean(Math.max(0, c.right - right)), bottom: clean(Math.max(0, c.bottom - bottom)), left: clean(Math.max(0, left - c.left))};
      const edges = Object.keys(overflow).filter(k => overflow[k] > 0);
      return {
        status: edges.length ? 'fail' : 'pass',
        message: edges.length
          ? `${label(child)} exceeds the content box of ${label(parent)} by ${edges.map(k => `${overflow[k]}px on the ${k}`).join(', ')}`
          : `${label(child)} lies inside the content box of ${label(parent)}`,
        evidence: {
          parent: {label: label(parent), rect: rect(p), contentBox: rect({left, top, right, bottom, width: right - left, height: bottom - top})},
          child: {label: label(child), rect: rect(c)}, overflow, edges,
        },
      };
    },

    noOverlap({a, b}, problems) {
      for (const [role, e] of [['a', a], ['b', b]]) if (!hasBox(e)) problems.push({target: role, code: 'no-box'});
      for (const [role, e] of [['a', a], ['b', b]]) {
        const by = transformed(e, true);
        if (by) problems.push({target: role, code: 'transformed', element: label(by)});
      }
      if (problems.length) return null;
      // An inline box broken over lines is several rects: the space between them is not the box.
      let best = null;
      for (const r of a.getClientRects()) for (const s of b.getClientRects()) {
        const left = Math.max(r.left, s.left), right = Math.min(r.right, s.right), top = Math.max(r.top, s.top), bottom = Math.min(r.bottom, s.bottom);
        if (right - left > EPSILON && bottom - top > EPSILON && (!best || (right - left) * (bottom - top) > best.width * best.height))
          best = {left, top, right, bottom, width: right - left, height: bottom - top};
      }
      return {
        status: best ? 'fail' : 'pass',
        message: best
          ? `${label(a)} and ${label(b)} overlap in a ${round(best.width)}×${round(best.height)}px area at (${round(best.left)}, ${round(best.top)})`
          : `${label(a)} and ${label(b)} do not overlap`,
        evidence: {
          a: {label: label(a), rect: rect(a.getBoundingClientRect())}, b: {label: label(b), rect: rect(b.getBoundingClientRect())},
          intersection: best && rect(best), nested: within(a, b) || within(b, a),
        },
      };
    },

    clickable({target}) {
      const rects = [...target.getClientRects()].filter(r => r.width > 0 && r.height > 0);
      const visible = rects.length > 0 && (typeof target.checkVisibility === 'function'
        ? target.checkVisibility({visibilityProperty: true}) : getComputedStyle(target).visibility === 'visible');
      const disabledBy = target.matches(':disabled') ? ':disabled' : target.getAttribute('aria-disabled') === 'true' ? 'aria-disabled' : target.closest('[inert]') ? 'inert' : null;
      // The centre of the first box fragment, as Playwright's click aims; the viewport is the root's client area
      // (without its scrollbars). Nothing is scrolled into view: a point outside is a failure at this scroll position.
      const first = rects[0];
      const x = first && first.left + first.width / 2, y = first && first.top + first.height / 2;
      const inViewport = !!first && x >= 0 && y >= 0 && x < root.clientWidth && y < root.clientHeight;
      let hit = null;
      if (inViewport) {
        hit = doc.elementFromPoint(x, y);
        for (let inner; hit?.shadowRoot && (inner = hit.shadowRoot.elementFromPoint(x, y)) && inner !== hit;) hit = inner;
      }
      const hitInfo = hit && {label: label(hit), isTarget: hit === target, insideTarget: hit !== target && within(hit, target)};
      const reached = !!hitInfo && (hitInfo.isTarget || hitInfo.insideTarget);
      const why = !visible ? 'is not visible' : disabledBy ? `is disabled (${disabledBy})` : !inViewport ? 'has its centre outside the viewport at this scroll position'
        : !hit ? 'is hit by nothing at its centre' : !reached ? `is covered at its centre by ${hitInfo.label}` : null;
      return {
        status: why ? 'fail' : 'pass',
        message: `${label(target)} ${why ?? `receives the pointer at its centre${hitInfo.insideTarget ? ` (through ${hitInfo.label})` : ''}`}`,
        evidence: {
          target: {label: label(target), rect: first ? rect(target.getBoundingClientRect()) : null},
          visible, enabled: !disabledBy, ...(disabledBy ? {disabledBy} : {}),
          point: first ? {x: round(x), y: round(y)} : null, inViewport, hit: hitInfo,
        },
      };
    },

    noHorizontalScroll({target}, problems) {
      const display = getComputedStyle(target).display;
      const isPage = target === root || target === doc.scrollingElement;
      if (!isPage && !hasBox(target)) problems.push({target: 'target', code: 'no-box'});
      else if (!isPage && display === 'inline') problems.push({target: 'target', code: 'inline'});
      if (problems.length) return null;
      // The page: the root's scroll width against the viewport, with the overflow the viewport takes (the root's,
      // or the body's when the root's is visible). A child that scrolls on its own holds its overflow inside it and
      // is listed apart, not counted.
      const el = isPage ? root : target;
      const scrollWidth = el.scrollWidth, clientWidth = el.clientWidth, overflow = Math.max(0, scrollWidth - clientWidth);
      let overflowX = getComputedStyle(el).overflowX;
      if (isPage && overflowX === 'visible' && doc.body) overflowX = getComputedStyle(doc.body).overflowX;
      const evidence = {scope: isPage ? 'page' : 'element', label: label(el), scrollWidth, clientWidth, overflow, overflowX};
      if (isPage) {
        const children = [];
        for (const e of root.querySelectorAll('*')) {
          if (e === doc.body && getComputedStyle(root).overflowX === 'visible') continue;
          if (['auto', 'scroll'].includes(getComputedStyle(e).overflowX) && e.scrollWidth > e.clientWidth)
            children.push({label: label(e), overflow: e.scrollWidth - e.clientWidth});
        }
        evidence.scrollableChildren = children.slice(0, 20);
        if (children.length > 20) evidence.scrollableChildrenLeft = children.length - 20;
      }
      const name = isPage ? 'the page' : label(el);
      return {
        status: overflow ? 'fail' : 'pass',
        message: overflow ? `${name} is ${overflow}px wider than its client width${['hidden', 'clip'].includes(overflowX) ? ` (overflow-x: ${overflowX} cuts it off)` : ''}` : `${name} has no horizontal overflow`,
        evidence,
      };
    },
  };

  const results = contracts.map(({kind, targets}) => {
    const base = {kind, basis: 'browser-observation', targets: Object.fromEntries(Object.entries(targets).map(([role, t]) => [role, t.description]))};
    const els = {}, problems = [];
    for (const [role, t] of Object.entries(targets)) {
      const {el, problem} = find(t);
      if (problem) problems.push({target: role, ...problem}); else els[role] = el;
    }
    if (!problems.length) {
      const docs = new Set(Object.values(els).map(e => e.ownerDocument));
      if (docs.size > 1 || !docs.has(doc)) problems.push({target: Object.keys(els)[0], code: 'other-frame'});
    }
    const result = !problems.length && checks[kind](els, problems);
    if (result) return {...base, ...result};
    const what = {missing: 'matches nothing', ambiguous: 'matches several elements', 'invalid-selector': 'is not a valid selector', 'other-frame': 'is in another frame',
      'no-box': 'has no box', inline: 'is an inline box', transformed: 'is rotated, skewed or scaled (its client rect only bounds it)'};
    return {...base, status: 'unknown', message: problems.map(p => `${p.target} (${base.targets[p.target]}) ${what[p.code]}${p.matches > 1 ? ` (${p.matches})` : ''}${p.element ? ` by ${p.element}` : ''}`).join('; '), problems, evidence: null};
  });
  const status = results.some(r => r.status === 'fail') ? 'fail' : results.some(r => r.status === 'unknown') ? 'unknown' : 'pass';
  return {
    basis: 'browser-observation', status,
    observedAt: {viewport: {width: innerWidth, height: innerHeight}, scroll: {x: scrollX, y: scrollY}, devicePixelRatio},
    results,
  };
}
