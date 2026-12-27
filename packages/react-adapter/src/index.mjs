// React (JSX) adapter for veriss, with the style systems that leave a static stylesheet: StyleX
// (stylex.create + stylex.props) and Linaria (css`` and styled.tag``), plus plain className strings with an external
// stylesheet. The JSX a component returns is a family of DOM trees: `cond && <X/>`, `cond ? <A/> : <B/>`, `xs.map(…)`
// item counts, and conditional class or style arguments are choices; the core (adapter-core) analyses every state.
//
// StyleX semantics: stylex.props(a, b, …) merges per property, the later argument winning, whatever the order of
// definition; a value may be an object of conditions ({default, ':hover', '@media …'}). Each element state gets one
// class holding its merged declarations, so the cascade sees what StyleX would apply. Linaria: a css`` template is a
// class rule in definition order (nesting with & and @media blocks is flattened); styled.tag`` is that tag with it.
//
// Unknown (never verified): components other than styled ones, children/props rendered from outside, dynamic class
// names or style objects of other shapes, StyleX values that are not static literals, Linaria interpolations,
// spreads other than stylex.props, and more states than maxStates.
import { parse } from '@babel/parser';
import postcss from 'postcss';
import { reactModules } from './modules.mjs';
import { reactSlice } from './slice.mjs';
import { summarizeGraph, storeResolver, product, merge, choose, conditionKey, analyzeStates, notCompiled, scopeEscapes, boundary, literalChoicesAgree, lowerNested, relocateSelectorWarnings, relocateFindings, authoredItems, listItems, itemsMisplaced } from 'veriss-adapter-core';
import { loadModule, binding, styledTag, evaluateStyled, evaluateExpression, isUnknownValue, symbolOf, symbolInfo, styledClass, stableClass, TooManyVariants, patternNames } from './styled-components.mjs';

// The AST nodes under a node (its child nodes, recursively), position data skipped.
const nodesOf = function* (node) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) { for (const n of node) yield* nodesOf(n); return; }
  if (typeof node.type !== 'string') return;
  yield node;
  for (const [k, v] of Object.entries(node)) if (!['loc', 'start', 'end', 'extra', 'leadingComments', 'trailingComments', 'innerComments'].includes(k)) yield* nodesOf(v);
};
// The names a function binds anywhere inside it: its parameters, declarations and those of the functions in it.
const boundNames = fn => new Set([...nodesOf(fn)].flatMap(n => n.type === 'VariableDeclarator' ? patternNames(n.id)
  : ['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression', 'ClassDeclaration', 'ClassExpression'].includes(n.type) ? [...(n.params ?? []).flatMap(patternNames), ...(n.id ? [n.id.name] : [])]
  : n.type === 'CatchClause' && n.param ? patternNames(n.param) : []));
// The identifiers a node reads (over-approximated: every Identifier under it, property names included).
const readsNames = (node, names) => [...nodesOf(node)].some(n => n.type === 'Identifier' && names.has(n.name));
import { typeMembers, literalValues, isTextType } from './types.mjs';
import { propLeak } from './dom-props.mjs';
import { readVanilla, isVanillaModule } from './vanilla-extract.mjs';
import { readCssModules, isCssModule, declaresNoshift, retiredOn } from 'veriss-adapter-core';

const escapeText = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeAttr = s => escapeText(s).replace(/"/g, '&quot;');
const voidTags = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const kebab = name => name.startsWith('--') ? name : name.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`).replace(/^ms-/, '-ms-');
// Numbers StyleX (and React's style prop) keep unitless; other numbers are px.
const unitless = new Set(['animationIterationCount', 'aspectRatio', 'flex', 'flexGrow', 'flexShrink', 'fontWeight', 'lineHeight', 'opacity', 'order', 'orphans', 'widows', 'zIndex', 'zoom', 'gridRow', 'gridColumn', 'gridRowStart', 'gridRowEnd', 'gridColumnStart', 'gridColumnEnd', 'columnCount', 'fillOpacity', 'strokeOpacity', 'tabSize']);
const cssValue = (prop, v) => typeof v === 'number' ? (v === 0 || unitless.has(prop) ? String(v) : `${v}px`) : String(v);
// SVG presentation props are camelCase in JSX and hyphenated in the markup (React's attribute names); viewBox and
// preserveAspectRatio keep their case.
const svgAttr = name => /^(?:stroke|fill|clip|font|text|stop|flood|lighting|marker|color|dominant|alignment|baseline|glyph|horiz|vert|underline|overline|strikethrough|word|letter|shape|image|pointer|paint|vector|enable)[A-Z]/.test(name) ? name.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`) : name === 'xlinkHref' ? 'xlink:href' : null;
const attrName = name => svgAttr(name) ?? ({ className: 'class', htmlFor: 'for', tabIndex: 'tabindex', autoFocus: 'autofocus', readOnly: 'readonly', maxLength: 'maxlength', colSpan: 'colspan', rowSpan: 'rowspan', srcSet: 'srcset', autoComplete: 'autocomplete', autoPlay: 'autoplay', playsInline: 'playsinline', crossOrigin: 'crossorigin', dateTime: 'datetime', encType: 'enctype', inputMode: 'inputmode' })[name] ?? name;
// the choices of children a styled wrapper's caller passes into styled(Base) are marked with this prefix while Base is
// expanded, so they stay apart from Base's own conditions and keep their name afterwards
const CALLER = '\0caller:';
const hash = text => { let h = 5381; for (const c of text) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0; return h.toString(36); };

// A static literal value (StyleX objects, style props): strings, numbers, null, nested objects, negative numbers.
function literal(node) {
  if (!node) return undefined;
  if (node.type === 'StringLiteral' || node.type === 'NumericLiteral') return node.value;
  if (node.type === 'NullLiteral') return null;
  if (node.type === 'UnaryExpression' && node.operator === '-' && node.argument.type === 'NumericLiteral') return -node.argument.value;
  if (node.type === 'TemplateLiteral' && !node.expressions.length) return node.quasis[0].value.cooked;
  if (node.type === 'ObjectExpression') {
    const out = {};
    for (const p of node.properties) {
      if (p.type !== 'ObjectProperty' || p.computed) return undefined;
      const key = p.key.type === 'Identifier' ? p.key.name : p.key.type === 'StringLiteral' ? p.key.value : undefined;
      const value = literal(p.value);
      if (key === undefined || value === undefined) return undefined;
      out[key] = value;
    }
    return out;
  }
  return undefined;
}

// Linaria: a css`` template's text as class rules: & is the class, nested @media and & blocks are lifted out.
// lines (optional): the source line of each line of text; each rule's selector is recorded in where with its line.
function linariaRules(className, text, lines, where) {
  const root = postcss.parse(`.${className}{${text}}`);
  const out = [];
  const walk = (rule, selector, media) => {
    const decls = rule.nodes.filter(n => n.type === 'decl').map(d => `${d.prop}:${d.value}${d.important ? ' !important' : ''}`);
    const line = lines?.[(rule.source?.start?.line ?? 1) - 1];
    if (where && line) for (const s of [selector, ...postcss.list.comma(selector)]) if (!where.has(s.trim())) where.set(s.trim(), line);
    if (decls.length) out.push(media ? `@media ${media}{${selector}{${decls.join(';')}}}` : `${selector}{${decls.join(';')}}`);
    for (const n of rule.nodes) {
      if (n.type === 'rule') walk(n, n.selector.includes('&') ? n.selector.replace(/&/g, selector) : `${selector} ${n.selector}`, media);
      else if (n.type === 'atrule' && n.name === 'media') walk(n, selector, media ? `${media} and ${n.params}` : n.params);
    }
  };
  walk(root.nodes[0], `.${className}`, null);
  return out.join('');
}

/**
 * Enumerate a React component's DOM states.
 * @param {string} source a module (JSX/TSX) whose default export (or `component`) is a function component
 * @param {{component?: string, maxStates?: number, eachCounts?: number[]}} options
 */
// inject (internal, styled(Component)): the component rendered by a styled wrapper, with the wrapper's classes as its
// className, the wrapper's children, and the props the wrapper was given ({v, choices} variants; v a literal or a symbol).
// jsx: 'react' (React's DOM: className, React's attribute rules and warnings) or 'solid' (Solid 1.x's: class, classList,
// style objects written as given, and the control flow components of solid-js as branches) or 'solid2' (Solid 2.0's:
// class as a string, an object or an array of them, no classList or attr:/bool:/use: namespaces, and Loading / Errored /
// Reveal / Repeat from solid-js and Dynamic / Portal from @solidjs/web).
export function expandReact(source, { component, maxStates = 64, eachCounts = [0, 1, 2], sourceLines = false, theme, file = 'component', resolveModule, dynamicValues, dynamics = [], ignoredDynamics = new Set(), keyframes = new Map(), inject, jsx = 'react', lineMap, summaries = [] } = {}) {
  // summaries: the child components checked by their summaries (ADR-0031): their tags are boxes, not Unknown.
  const summarizedNames = new Set(summaries);
  let passedIds = 0;
  // A template position as the author wrote it: lineMap ({line, column} → {line, column}) maps a position in a module
  // another compiler generated (veriss-tsrx) back to its source; without it, the position in this module.
  const pos = loc => loc && (lineMap ? lineMap(loc.start) : loc.start);
  const ast = parse(source, { sourceType: 'module', plugins: ['jsx', 'typescript'] });
  const solid2 = jsx === 'solid2', solid = jsx === 'solid' || solid2;
  // Solid's control flow, by its local name: only what is imported from solid-js (a local Show is a component).
  // (Index is not in Solid 2.0: imported there, it is named so that it is reported, not taken for a component.)
  const flowNames = new Map();
  const flowFrom = solid2 ? ['solid-js', '@solidjs/web'] : ['solid-js', 'solid-js/web'];
  const flowKinds = solid2 ? ['Show', 'For', 'Index', 'Switch', 'Match', 'Dynamic', 'Portal', 'Loading', 'Errored', 'Reveal', 'Repeat'] : ['Show', 'For', 'Index', 'Switch', 'Match', 'Dynamic', 'Portal'];
  if (solid) for (const stmt of ast.program.body) if (stmt.type === 'ImportDeclaration' && flowFrom.includes(stmt.source.value))
    for (const sp of stmt.specifiers) { const imported = sp.type === 'ImportSpecifier' ? sp.imported.name ?? sp.imported.value : null; if (flowKinds.includes(imported)) flowNames.set(sp.local.name, imported); }
  // styled-components (imported from 'styled-components'): evaluated per element from the props it passes.
  // Imported styled modules are read through options.resolveModule(specifier, importerFile).
  const sc = loadModule({ file, source, ast }, resolveModule), scBlocks = inject?.blocks ?? new Map();
  // the StyleX and Linaria CSS of components rendered by styled wrappers (styled(Base)), one entry per module / class
  const baseCSS = inject?.baseCSS ?? new Map();
  let restName = null, destructuredNames = new Set();
  const unknowns = [], assumptions = new Set(), templateErrors = [], mapItems = new Map();
  const unknown = (code, message) => { if (!unknowns.some(u => u.message === message)) unknowns.push({ code, message }); };
  // The names the component binds itself (parameters, declarations, nested functions): such a name shadows the module's
  // binding of it (an import, a constant, a css`` class), so the module's value is not what it reads.
  const componentNames = () => (componentBound ??= target?.fn ? boundNames(target.fn) : new Set());
  const shadowed = name => componentNames().has(name);
  // a module value of an expression: not when it reads a name the component binds
  const moduleValue = e => readsNames(e, componentNames()) ? undefined : evaluate(e);
  // the component's value of an expression: not when it reads a name the component binds where the analysis does not
  // hold it (a var, a nested function's names), which would fall back to the module's
  const componentValue = e => {
    const held = new Set([...(componentEnv?.bindings ?? []).flatMap(([p]) => patternNames(p)), ...(componentEnv?.scope ?? []).map(([n]) => n), ...(propsName ? [propsName] : [])]);
    return readsNames(e, new Set([...componentNames()].filter(n => !held.has(n)))) ? null : staticVariants(e);
  };
  // vanilla-extract: the .css.ts modules imported (read through resolveModule), by the local names that bind them.
  const veBindings = new Map(), veEntries = [];
  if (resolveModule && !inject) for (const stmt of ast.program.body) {
    if (stmt.type !== 'ImportDeclaration' || stmt.importKind === 'type') continue;
    const r = resolveModule(stmt.source.value, file);
    if (!r || !isVanillaModule(r.source)) continue;
    veEntries.push(r);
    for (const s of stmt.specifiers) veBindings.set(s.local.name, { file: r.file, name: s.type === 'ImportNamespaceSpecifier' ? '*' : s.type === 'ImportDefaultSpecifier' ? 'default' : s.imported.name ?? s.imported.value });
  }
  const ve = veEntries.length ? readVanilla(veEntries, resolveModule) : null;
  for (const u of ve?.unknowns ?? []) unknowns.push(u);
  // CSS Modules: the *.module.css imported (through resolveModule, else from disk next to the file), by local name
  const cmBindings = new Map(), cmImports = [];
  if (!inject) for (const stmt of ast.program.body) {
    if (stmt.type !== 'ImportDeclaration' || stmt.importKind === 'type' || !isCssModule(stmt.source.value)) continue;
    cmImports.push({ specifier: stmt.source.value, importer: file });
    for (const s of stmt.specifiers) cmBindings.set(s.local.name, { specifier: stmt.source.value, name: s.type === 'ImportNamespaceSpecifier' ? '*' : s.type === 'ImportDefaultSpecifier' ? 'default' : s.imported.name ?? s.imported.value });
  }
  const cm = cmImports.length ? readCssModules(cmImports, resolveModule) : null;
  for (const u of cm?.unknowns ?? []) unknowns.push(u);
  const limit = { maxStates, onLimit: max => unknown('U_REACT_STATES', `more than ${max} component states; raise maxStates or split the component`) };
  const empty = [{ html: '', choices: {} }];
  // Props typed as a union of string or number literals (status: 'Active' | 'Pending review'): their text is one of
  // those values, a state each (the choice is the prop's value).
  let literalProps = new Map(), propsName = null, textProps = new Set(), componentEnv = null, componentBound = null, staticVariants = () => null; const defaultProps = new Map();
  const text = node => source.slice(node.start, node.end);
  // a condition's key; props.x (the parameter not destructured) is the prop x, as a destructured x would be
  const keyOf = node => { const { key, negate } = conditionKey(text(node)); const name = propsName && key.startsWith(`${propsName}.`) ? key.slice(propsName.length + 1) : null; return { key: name && /^[\w$]+$/.test(name) ? name : key, negate }; };
  // JavaScript's truthiness of a literal (0, '', null, false are false), or undefined when the value is not a literal
  const literalTruth = node => ['BooleanLiteral', 'NumericLiteral', 'StringLiteral'].includes(node?.type) ? Boolean(node.value) : node?.type === 'NullLiteral' || (node?.type === 'Identifier' && node.name === 'undefined') ? false : undefined;
  const choice = (node, value) => { const { key, negate } = keyOf(node); return choose(key, value !== negate); };

  // Module-level styles: stylex.create objects, Linaria css`` classes and styled components.
  const stylex = new Map(), linaria = new Map(), styled = new Map(), constants = new Map(), cssText = [];
  // Linaria: the source line of each rule's selector (as written, with :global(…), and as analysed, without), for the
  // findings on a selector that the generated class names (.lx-form :global(body)) cannot locate in the source.
  const linariaLines = new Map();
  // styled-components: the classes it generates for this component's elements (owned by it; component scope), and the
  // createGlobalStyle components, whose CSS applies to the whole page (an escape from the component).
  const scOwned = new Set(), globalStyles = new Map(), globalEscapes = [];
  // Props that reach a DOM element without being an attribute there (#26), one per JSX attribute.
  const propLeaks = new Map();
  const leakMessage = (tag, key, value, leak, styledName) => {
    const shown = value === undefined ? '…' : String(value);
    const what = leak.kind === 'case' ? `React warns "Invalid DOM property \`${key}\`. Did you mean \`${leak.react}\`?"`
      : leak.kind === 'boolean' ? `React warns "Received \`${value}\` for a non-boolean attribute \`${key}\`" and leaves it out`
      : leak.kind === 'unrecognized' ? `React warns "React does not recognize the \`${key}\` prop on a DOM element" and ${typeof value === 'boolean' ? 'leaves it out' : `writes ${key}="${shown}" on <${tag}>`}`
      : `React writes ${key}="${shown}" on <${tag}>, which is not an HTML attribute`;
    const fix = leak.kind === 'case' ? `write ${leak.react}`
      : styledName ? `${styledName} passes it on to the DOM (styled-components forwards every prop but transient ones): name it $${key}, or leave it out with .withConfig({ shouldForwardProp })`
      : leak.kind === 'boolean' ? 'pass a string, or undefined to leave it out' : `remove it, or name it data-${key.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`)}`;
    return `<${styledName ?? tag} ${key}>: ${what}. ${fix[0].toUpperCase()}${fix.slice(1)}`;
  };
  // Interpolations Linaria evaluates at build time from the module: constants (strings, numbers, object members), a
  // css`` class (its bare name, as Linaria inserts it) and a styled component (.its-class). Others (functions of props,
  // imports) are Unknown (undefined).
    const evaluate = node => {
      if (node.type === 'Identifier') {
        if (constants.has(node.name) && ['string', 'number'].includes(typeof constants.get(node.name))) return String(constants.get(node.name));
        if (linaria.has(node.name)) return linaria.get(node.name);
        if (styled.has(node.name)) return `.${styled.get(node.name).className}`;
        return undefined;
      }
      if (node.type === 'MemberExpression') {
        const path = [];
        let n = node;
        while (n.type === 'MemberExpression') { const key = !n.computed ? n.property.name : n.property.type === 'StringLiteral' || n.property.type === 'NumericLiteral' ? n.property.value : undefined; if (key === undefined) return undefined; path.unshift(key); n = n.object; }
        if (n.type !== 'Identifier' || !constants.has(n.name)) return undefined;
        let value = constants.get(n.name);
        for (const key of path) { if (value === null || typeof value !== 'object' || !Object.hasOwn(value, key)) return undefined; value = value[key]; }
        return ['string', 'number'].includes(typeof value) ? String(value) : undefined;
      }
      const value = literal(node);
      return ['string', 'number'].includes(typeof value) ? String(value) : undefined;
    };
  // A css`` template's rules under className, with the source line of each of its lines; false when its CSS cannot be read.
  const cssClass = (name, quasi, parts, className) => {
    const body = quasi.quasis.map((q, i) => q.value.cooked + (parts[i] ?? '')).join('');
    // The source line of each line of the body: a line break in the template is one in the source; an
    // interpolation's value (one line) stands where the source's ${…} was, which may span lines.
    const bodyLines = [];
    if (quasi.quasis[0]?.loc) {
      let line = quasi.quasis[0].loc.start.line; bodyLines.push(line);
      quasi.quasis.forEach((q, i) => {
        for (const c of String(q.value.cooked ?? q.value.raw)) if (c === '\n') bodyLines.push(++line);
        if (i < parts.length) { for (const c of parts[i]) if (c === '\n') bodyLines.push(line); line = quasi.quasis[i + 1].loc.start.line; }
      });
    }
    // CSS postcss cannot read (an unclosed block) is Unknown, as a styled-components template's is (U_STYLED_CSS):
    // the class is kept on its elements with no rules.
    try { cssText.push(linariaRules(className, body, bodyLines, linariaLines)); }
    catch (error) { if (error?.name !== 'CssSyntaxError') throw error; unknown('U_LINARIA_CSS', `${name}: its CSS cannot be read (${error.reason})`); return false; }
    return true;
  };
  for (const stmt of ast.program.body) {
    const decls = stmt.type === 'VariableDeclaration' ? stmt.declarations : stmt.type === 'ExportNamedDeclaration' && stmt.declaration?.type === 'VariableDeclaration' ? stmt.declaration.declarations : [];
    for (const d of decls) {
      const init = d.init, name = d.id?.name;
      if (!init || !name) continue;
      // A module-level constant (a string, number or object of them) that Linaria templates may interpolate.
      if (stmt.kind === 'const' || stmt.declaration?.kind === 'const') { const value = literal(init); if (value !== undefined && value !== null) constants.set(name, value); }
      if (sc.defs.has(name) || sc.fragments.has(name)) continue;
      if (init.type === 'TaggedTemplateExpression' && sc.names.createGlobalStyle && text(init.tag) === sc.names.createGlobalStyle) { globalStyles.set(name, init.loc?.start.line); continue; }
      if (init.type === 'CallExpression' && text(init.callee) === 'stylex.create') {
        const value = literal(init.arguments[0]);
        if (value === undefined) { unknown('U_STYLEX_DYNAMIC', `stylex.create for ${name} is not a static literal`); continue; }
        stylex.set(name, value);
      } else if (init.type === 'TaggedTemplateExpression' && (text(init.tag) === 'css' || /^styled\.\w+$/.test(text(init.tag)) || (init.tag.type === 'CallExpression' && text(init.tag.callee) === 'styled'))) {
        // Interpolations Linaria evaluates at build time from the module: constants (strings, numbers, object
        // members), a css`` class (its bare name, as Linaria inserts it) and a styled component (.its-class). Others
        // (functions of props, imports) are Unknown.
        const parts = init.quasi.expressions.map(evaluate);
        const failed = init.quasi.expressions.find((e, i) => parts[i] === undefined);
        if (failed) { unknown('U_LINARIA_INTERPOLATION', `${name}: the interpolation \${${text(failed)}} in a Linaria template is not a module constant or class`); continue; }
        const className = `lx-${name}`;
        if (!cssClass(name, init.quasi, parts, className)) continue;
        if (text(init.tag) === 'css') linaria.set(name, className);
        else styled.set(name, { tag: init.tag.type === 'MemberExpression' ? init.tag.property.name : literal(init.tag.arguments[0]), className });
      }
    }
  }

  // StyleX: the merged declarations of a list of style refs, as one class and its rules.
  const stylexRules = new Map();
  const stylexClass = refs => {
    const merged = {};
    for (const [ns, key] of refs) {
      const block = stylex.get(ns)?.[key];
      if (!block) { unknown('U_STYLEX_REF', `${ns}.${key} is not a static stylex.create entry`); continue; }
      Object.assign(merged, block);
    }
    const id = `sx-${hash(JSON.stringify(merged))}`;
    if (!stylexRules.has(id)) {
      const base = [], conditional = [];
      for (const [prop, value] of Object.entries(merged)) {
        if (value === null) continue;
        if (typeof value === 'object') {
          for (const [cond, v] of Object.entries(value)) {
            if (v === null) continue;
            const decl = `${kebab(prop)}:${cssValue(prop, v)}`;
            if (cond === 'default') base.push(decl);
            else if (cond.startsWith(':')) conditional.push(`.${id}${cond}{${decl}}`);
            else if (cond.startsWith('@media') || cond.startsWith('@container') || cond.startsWith('@supports')) conditional.push(`${cond}{.${id}{${decl}}}`);
            else unknown('U_STYLEX_CONDITION', `StyleX condition ${cond} is not modeled`);
          }
        } else base.push(`${kebab(prop)}:${cssValue(prop, value)}`);
      }
      // StyleX gives a longhand priority over a shorthand that sets it (paddingBottom over padding), whatever their
      // order: such longhands go into a second rule of higher specificity, so the shorthand never overrides them and
      // no rule writes the same property twice.
      const nameOf = decl => decl.slice(0, decl.indexOf(':'));
      const extra = { gap: ['row-gap', 'column-gap'], inset: ['top', 'right', 'bottom', 'left'], 'place-items': ['align-items', 'justify-items'], 'place-content': ['align-content', 'justify-content'], 'place-self': ['align-self', 'justify-self'], overflow: ['overflow-x', 'overflow-y'] };
      const shorthands = new Set(base.map(nameOf));
      const longhandOfPresent = name => [...shorthands].some(sh => sh !== name && (name.startsWith(`${sh}-`) || extra[sh]?.includes(name)));
      const strong = base.filter(decl => longhandOfPresent(nameOf(decl))), weak = base.filter(decl => !longhandOfPresent(nameOf(decl)));
      stylexRules.set(id, `.${id}{${weak.join(';')}}${strong.length ? `.${id}.${id}{${strong.join(';')}}` : ''}${conditional.join('')}`);
    }
    return id;
  };
  // A stylex.props argument: refs variants.
  const refVariants = node => {
    if (!node || node.type === 'NullLiteral' || (node.type === 'Identifier' && node.name === 'undefined') || (node.type === 'BooleanLiteral' && !node.value)) return [{ refs: [], choices: {} }];
    if (node.type === 'MemberExpression' && node.object.type === 'Identifier' && stylex.has(node.object.name)) return [{ refs: [[node.object.name, node.property.name ?? node.property.value]], choices: {} }];
    if (node.type === 'LogicalExpression' && node.operator === '&&') return [...refVariants(node.right).map(v => ({ ...v, choices: merge(v.choices, choice(node.left, true)) })), { refs: [], choices: choice(node.left, false) }].filter(v => v.choices);
    if (node.type === 'ConditionalExpression') return [...refVariants(node.consequent).map(v => ({ ...v, choices: merge(v.choices, choice(node.test, true)) })), ...refVariants(node.alternate).map(v => ({ ...v, choices: merge(v.choices, choice(node.test, false)) }))].filter(v => v.choices);
    if (node.type === 'ArrayExpression') return node.elements.reduce((acc, el) => acc.flatMap(l => refVariants(el).map(r => { const choices = merge(l.choices, r.choices); return choices && { refs: [...l.refs, ...r.refs], choices }; }).filter(Boolean)), [{ refs: [], choices: {} }]);
    unknown('U_STYLEX_ARGUMENT', `stylex.props argument ${text(node)} is not a static style or a condition of one`);
    return [{ refs: [], choices: {} }];
  };
  // A className expression: class-list variants (strings, Linaria classes, ternaries, &&, cx/clsx/classNames calls).
  // An inline css``'s classes (false: its CSS could not be read), and the values of an interpolation that is a
  // condition of values the component determines (wide ? '600px' : '100px'), each under its condition.
  const inlineClasses = new Map();
  const interpolationVariants = e => {
    if (e.type !== 'ConditionalExpression') return null;
    const branch = (n, held) => { const v = moduleValue(n); const list = v !== undefined ? [{ v, choices: {} }] : componentValue(n) ?? interpolationVariants(n); return list?.map(r => ({ v: r.v, choices: merge(r.choices, choice(e.test, held)) })).filter(r => r.choices) ?? null; };
    const yes = branch(e.consequent, true), no = branch(e.alternate, false);
    return yes && no ? [...yes, ...no] : null;
  };
  // A class read from a vanilla-extract module (styles.root, width[props.size]): its class list per value, or null
  // when the expression does not start at such an import.
  const vanillaClasses = node => {
    const values = n => {
      if (n.type === 'Identifier' && veBindings.has(n.name) && shadowed(n.name)) return [{ v: undefined, choices: {} }];
      if (n.type === 'Identifier' && veBindings.has(n.name)) { const b = veBindings.get(n.name), ex = ve.exports.get(b.file) ?? {}; return [{ v: b.name === '*' ? ex : Object.hasOwn(ex, b.name) ? ex[b.name] : undefined, choices: {} }]; }
      if (n.type !== 'MemberExpression' && n.type !== 'OptionalMemberExpression') return null;
      const base = values(n.object);
      if (!base) return null;
      const keys = !n.computed ? [{ v: n.property.name, choices: {} }] : staticVariants(n.property);
      if (!keys) return [{ v: undefined, choices: {} }];
      return base.flatMap(b => keys.map(k => { const choices = merge(b.choices, k.choices); return choices && { v: b.v !== null && typeof b.v === 'object' && !ve.isUnknown(b.v) && Object.hasOwn(b.v, k.v) ? b.v[k.v] : undefined, choices }; }).filter(Boolean));
    };
    const list = values(node);
    if (!list) return null;
    const bad = list.find(r => typeof r.v !== 'string');
    if (bad) { unknown('U_VANILLA_EXTRACT', `${text(node)} is not a vanilla-extract class known statically${ve.isUnknown(bad.v) ? ` (${ve.why(bad.v)})` : ''}`); return [{ classes: [], choices: {} }]; }
    return list.map(r => ({ classes: r.v.split(/\s+/).filter(Boolean), choices: r.choices }));
  };
  // A class read from a CSS module (styles.card, styles['title-big'], styles[props.tone]): its class list per value, or
  // null when the expression does not start at such an import. A name the module does not define is an error (the
  // element gets no class from it); a camelCase name whose dashed form it defines depends on the bundler's
  // localsConvention: Unknown. Classes of a module that is not resolved are Unknown (reported when it was read).
  const cmReported = new Set();
  const cmClasses = node => {
    const values = n => {
      if (n.type === 'Identifier' && cmBindings.has(n.name) && !shadowed(n.name)) {
        const b = cmBindings.get(n.name), at = cm.files.get(b.specifier);
        if (!at) return [{ unresolved: true, choices: {} }];
        const ex = cm.exports.get(at);
        return [b.name === 'default' || b.name === '*' ? { v: ex, of: ex, key: null, file: at, choices: {} } : { v: ex[b.name], of: ex, key: b.name, file: at, choices: {} }];
      }
      if (n.type !== 'MemberExpression' && n.type !== 'OptionalMemberExpression') return null;
      const base = values(n.object);
      if (!base) return null;
      const keys = !n.computed ? [{ v: n.property.name, choices: {} }] : staticVariants(n.property);
      if (!keys) return [{ dynamic: true, choices: {} }];
      return base.flatMap(b => b.unresolved || b.dynamic ? [b] : keys.map(k => { const choices = merge(b.choices, k.choices); return choices && { v: b.v && typeof b.v === 'object' && Object.hasOwn(b.v, k.v) ? b.v[k.v] : undefined, of: b.v, key: k.v, file: b.file, choices }; }).filter(Boolean));
    };
    const list = values(node);
    if (!list) return null;
    return list.map(r => {
      if (r.unresolved) return { classes: [], choices: r.choices };
      if (r.dynamic) { unknown('U_CSS_MODULES', `${text(node)} is not a CSS module class known statically`); return { classes: [], choices: r.choices }; }
      if (typeof r.v === 'string') return { classes: r.v.split(/\s+/).filter(Boolean), choices: r.choices };
      const dashed = typeof r.key === 'string' && String(r.key).replace(/[A-Z]/g, c => `-${c.toLowerCase()}`);
      if (r.of && typeof r.of === 'object' && dashed && dashed !== r.key && Object.hasOwn(r.of, dashed)) unknown('U_CSS_MODULES', `${text(node)}: the module has .${dashed}; whether ${r.key} names it depends on the bundler's localsConvention (camelCase)`);
      else if (r.of && typeof r.of === 'object' && r.key !== null && cm.partial.has(r.file)) unknown('U_CSS_MODULES', `${text(node)}: the CSS module has no class .${r.key} in the parts that were read`);
      else if (r.of && typeof r.of === 'object' && r.key !== null) {
        const message = `${text(node)}: the CSS module has no class .${r.key}, so the element gets no class from it`;
        if (!cmReported.has(message)) { cmReported.add(message); templateErrors.push({ code: 'E_CSS_MODULE_CLASS', message, ...(node.loc ? { line: pos(node.loc).line } : {}) }); }
      } else unknown('U_CSS_MODULES', `${text(node)} is not a class of the CSS module`);
      return { classes: [], choices: r.choices };
    });
  };
  // { name: condition }'s key as class names: a name (several when it has spaces), or a computed key whose value is known
  // statically (a css`` class, a constant); null when it is not
  const keyClasses = p => {
    if (p.type !== 'ObjectProperty') return null;
    const k = p.key, split = t => String(t).split(/\s+/).filter(Boolean);
    if (!p.computed) return split(k.name ?? k.value);
    if (k.type === 'StringLiteral') return split(k.value);
    if (k.type === 'TemplateLiteral' && !k.expressions.length) return split(k.quasis[0].value.cooked);
    // a name the component binds itself shadows the module's: not read
    if (k.type === 'Identifier' && shadowed(k.name)) return null;
    if (k.type === 'Identifier' && linaria.has(k.name)) return [linaria.get(k.name)];
    if (k.type === 'Identifier' && typeof constants.get(k.name) === 'string') return split(constants.get(k.name));
    // a CSS module's class ([styles.open]): its classes, when they are one list
    if (cm) { const v = cmClasses(k); if (v?.length === 1 && !Object.keys(v[0].choices).length) return v[0].classes; }
    return null;
  };
  // The class names a Solid 2.0 class object or array writes in its keys and string items (null when a key is not known)
  // (a condition names the classes of both its branches; a css`` in the JSX names a class of its own text; any other
  // item: null, so the value is Unknown)
  const solidClassNames = node => {
    if (!node || node.type === 'BooleanLiteral' || node.type === 'NullLiteral' || (node.type === 'Identifier' && node.name === 'undefined')) return [];
    const split = t => String(t).split(/\s+/).filter(Boolean);
    const all = node.type === 'ObjectExpression' ? node.properties.map(keyClasses)
      : node.type === 'ArrayExpression' ? node.elements.map(solidClassNames)
      : node.type === 'StringLiteral' ? [split(node.value)]
      : node.type === 'TemplateLiteral' && !node.expressions.length ? [split(node.quasis[0].value.cooked)]
      : node.type === 'Identifier' && !shadowed(node.name) && linaria.has(node.name) ? [[linaria.get(node.name)]]
      : node.type === 'Identifier' && !shadowed(node.name) && typeof constants.get(node.name) === 'string' ? [split(constants.get(node.name))]
      : node.type === 'LogicalExpression' && node.operator === '&&' ? [solidClassNames(node.right)]
      : node.type === 'ConditionalExpression' ? [solidClassNames(node.consequent), solidClassNames(node.alternate)]
      : node.type === 'TaggedTemplateExpression' && node.tag.type === 'Identifier' && node.tag.name === sc.names.cssClass ? [[]]
      : [null];
    return all.some(n => !n) ? null : all.flat();
  };
  const classVariants = node => {
    if (!node) return [{ classes: [], choices: {} }];
    if (ve) { const v = vanillaClasses(node); if (v) return v; }
    if (cm) { const v = cmClasses(node); if (v) return v; }
    if (node.type === 'StringLiteral') return [{ classes: node.value.split(/\s+/).filter(Boolean), choices: {} }];
    if (node.type === 'TemplateLiteral' && !node.expressions.length) return [{ classes: node.quasis[0].value.cooked.split(/\s+/).filter(Boolean), choices: {} }];
    if (node.type === 'Identifier' && linaria.has(node.name) && !shadowed(node.name)) return [{ classes: [linaria.get(node.name)], choices: {} }];
    // `${a} ${b} literal`: each expression a whole class list, separated from its neighbours by whitespace (an
    // expression glued to text, as in `btn-${size}`, builds a class name: not a class list).
    if (node.type === 'TemplateLiteral') {
      const q = node.quasis.map(x => x.value.cooked);
      if (q.every((t, i) => (i === 0 || t === '' && i === q.length - 1 || /^\s/.test(t)) && (i === q.length - 1 || i === 0 && t === '' || /\s$/.test(t)))) {
        const parts = [{ classes: q.join(' ').split(/\s+/).filter(Boolean), choices: {} }, ...node.expressions.map(e => classVariants(e))];
        return parts.slice(1).reduce((acc, ps) => acc.flatMap(l => ps.map(r => { const choices = merge(l.choices, r.choices); return choices && { classes: [...l.classes, ...r.classes], choices }; }).filter(Boolean)), [parts[0]]);
      }
    }
    if (node.type === 'NullLiteral' || (node.type === 'BooleanLiteral' && !node.value) || (node.type === 'Identifier' && node.name === 'undefined')) return [{ classes: [], choices: {} }];
    if (node.type === 'LogicalExpression' && node.operator === '&&') return [...classVariants(node.right).map(v => ({ ...v, choices: merge(v.choices, choice(node.left, true)) })), { classes: [], choices: choice(node.left, false) }].filter(v => v.choices);
    if (node.type === 'ConditionalExpression') return [...classVariants(node.consequent).map(v => ({ ...v, choices: merge(v.choices, choice(node.test, true)) })), ...classVariants(node.alternate).map(v => ({ ...v, choices: merge(v.choices, choice(node.test, false)) }))].filter(v => v.choices);
    // solid-styled-components' css`` written in the JSX (evaluated at render, unlike Linaria's at build time): a class
    // per CSS text, its interpolations module constants or values the component determines (literals, literal-union
    // props, conditions of them), each value a state.
    if (node.type === 'TaggedTemplateExpression' && node.tag.type === 'Identifier' && node.tag.name === sc.names.cssClass && !shadowed(node.tag.name)) {
      const values = node.quasi.expressions.map(e => { const v = moduleValue(e); return v !== undefined ? [{ v, choices: {} }] : componentValue(e) ?? interpolationVariants(e); });
      const failed = node.quasi.expressions.find((e, i) => !values[i]);
      if (failed) { unknown('U_LINARIA_INTERPOLATION', `css\`…\` at line ${node.loc?.start.line}: the interpolation \${${text(failed)}} is not a module constant or a value the component determines`); return [{ classes: [], choices: {} }]; }
      // (bounded by maxStates at each step: n two-valued interpolations are 2^n combinations)
      const combos = values.reduce((acc, list) => { const next = acc.flatMap(a => list.map(r => { const choices = merge(a.choices, r.choices); return choices && { vs: [...a.vs, String(r.v)], choices }; }).filter(Boolean)); if (next.length > maxStates) { limit.onLimit(maxStates); return next.slice(0, maxStates); } return next; }, [{ vs: [], choices: {} }]);
      return combos.map(({ vs, choices }) => {
        const className = `lx-inline-${hash(node.quasi.quasis.map((q, i) => q.value.cooked + (vs[i] ?? '')).join(''))}`;
        if (!inlineClasses.has(className)) inlineClasses.set(className, cssClass(`css\`…\` at line ${node.loc?.start.line}`, node.quasi, vs, className));
        return { classes: inlineClasses.get(className) ? [className] : [], choices };
      });
    }
    if (node.type === 'CallExpression' && ['cx', 'clsx', 'classNames', 'classnames'].includes(text(node.callee))) {
      return node.arguments.reduce((acc, arg) => {
        // (a key as Solid's classList reads it: a name, or a computed key known statically, as [styles.active])
        const parts = arg.type === 'ObjectExpression' ? arg.properties.reduce((a, p) => a.flatMap(l => {
          const names = keyClasses(p);
          if (!names) { unknown('U_REACT_DYNAMIC_CLASS', `${text(node.callee)}({ ${text(p)} }): the key's class is not known statically`); return [l]; }
          return [true, false].map(on => { const choices = merge(l.choices, choice(p.value, on)); return choices && { classes: on ? [...l.classes, ...names] : l.classes, choices }; }).filter(Boolean);
        }), [{ classes: [], choices: {} }]) : classVariants(arg);
        return acc.flatMap(l => parts.map(r => { const choices = merge(l.choices, r.choices); return choices && { classes: [...l.classes, ...r.classes], choices }; }).filter(Boolean));
      }, [{ classes: [], choices: {} }]);
    }
    // Solid 2.0's class: { name: condition } (each name, several when it has spaces, present while its condition holds) and
    // arrays of class values (nested; true and false are skipped). A name in more than one place: a later object's key
    // overrides an earlier one (Object.assign), not modeled.
    if (solid2 && (node.type === 'ObjectExpression' || node.type === 'ArrayExpression')) {
      const named = solidClassNames(node);
      if (!named || new Set(named).size !== named.length) { unknown('U_REACT_DYNAMIC_CLASS', `class={${text(node)}} ${named ? 'names a class in more than one place' : 'has a key or an item whose classes are not known statically'}`); return [{ classes: [], choices: {} }]; }
      const join = (acc, parts) => { const next = acc.flatMap(l => parts.map(r => { const choices = merge(l.choices, r.choices); return choices && { classes: [...l.classes, ...r.classes], choices }; }).filter(Boolean)); if (next.length > maxStates) { limit.onLimit(maxStates); return next.slice(0, maxStates); } return next; };
      if (node.type === 'ArrayExpression') return node.elements.reduce((acc, el) => join(acc, el?.type === 'BooleanLiteral' ? [{ classes: [], choices: {} }] : classVariants(el)), [{ classes: [], choices: {} }]);
      return node.properties.reduce((acc, p) => {
        const names = keyClasses(p), known = literalTruth(p.value);
        return join(acc, known !== undefined ? [{ classes: known ? names : [], choices: {} }] : [true, false].map(on => ({ classes: on ? names : [], choices: choice(p.value, on) })));
      }, [{ classes: [], choices: {} }]);
    }
    if (inject && ((node.type === 'Identifier' && node.name === 'className') || (node.type === 'MemberExpression' && !node.computed && propsName && node.object.type === 'Identifier' && node.object.name === propsName && node.property.name === 'className'))) return [{ classes: inject.classes, choices: {} }];
    unknown('U_REACT_DYNAMIC_CLASS', `className={${text(node)}} is not a literal, a Linaria class or a condition of them`);
    return [{ classes: [], choices: {} }];
  };

  // A styled-components element: its tag (through styled(Base) chains), stable classes, and one class per evaluated
  // CSS of each component in the chain, base first (its rules come first, so the extension wins at equal specificity).
  function styledElement(name, node, def) {
    const chain = [];
    for (let d = def; d; ) {
      chain.unshift(d);
      if (!d.base) break;
      const b = binding(d.mod, d.base);
      // solid-styled-components gives the base a class of its own, in an order not modeled here
      if (d.mod?.names.flavor === 'goober') { unknown('U_STYLED_BASE', `${d.name} extends ${d.base}: how solid-styled-components orders the classes of styled(Component) is not modeled; its markup is analysed with that component`); return null; }
      if (b?.kind === 'component') { chain[0].baseComponent = b; break; }
      if (b?.kind !== 'def') { unknown('U_STYLED_BASE', `${d.name} extends ${d.base}, which is not a styled component${b?.kind === 'missing' ? ` (${b.message})` : ''}; its markup is analysed with that component`); return null; }
      d = b.def;
    }
    // .attrs / .withConfig the analysis does not read: the props that reach the element are not known
    const unread = chain.find(d => d.unmodeled);
    if (unread) { unknown('U_STYLED_CONFIG', `<${name}>: ${unread.name}'s ${unread.unmodeled}; the props it passes or forwards are not known`); return null; }
    // attrs (base first, a later one winning) are props the component passes itself: they replace the element's own of
    // the same name in place, and the rest follow (styled-components' order, checked against its server render)
    const attrs = chain.flatMap(d => d.attrs ?? []);
    if (attrs.length) {
      const own = new Map(attrs), literal = v => typeof v === 'string' ? { type: 'StringLiteral', value: v } : { type: 'JSXExpressionContainer', expression: { type: typeof v === 'number' ? 'NumericLiteral' : 'BooleanLiteral', value: v } };
      const synth = key => ({ type: 'JSXAttribute', name: { type: 'JSXIdentifier', name: key }, value: literal(own.get(key)), loc: node.openingElement.loc });
      const placed = new Set(), list = [];
      for (const a of node.openingElement.attributes) {
        const key = a.type === 'JSXAttribute' && a.name.type === 'JSXIdentifier' ? a.name.name : null;
        if (key !== null && own.has(key)) { if (!placed.has(key)) { list.push(synth(key)); placed.add(key); } continue; }
        list.push(a);
      }
      for (const key of own.keys()) if (!placed.has(key)) list.push(synth(key));
      node = { ...node, openingElement: { ...node.openingElement, attributes: list } };
    }
    const excluded = new Set(chain.flatMap(d => d.excluded ?? []));
    // overridden: attributes written before the spread, which a prop the spread carries replaces (the later one wins)
    let props = new Map(), forwarded = null, overridden = new Set();
    for (const a of node.openingElement.attributes) {
      if (a.type === 'JSXSpreadAttribute') {
        // the component's own props spread on: {...rest} carries what was not destructured by name, {...props} all
        const arg = a.argument.type === 'Identifier' ? a.argument.name : null;
        if (arg && (arg === restName || arg === propsName)) { forwarded = arg === restName ? destructuredNames : new Set(); overridden = new Set(props.keys()); }
        else unknown('U_STYLED_PROPS', `<${name}> spreads ${text(a.argument)}; the props its styles read are not known`);
        continue;
      }
      const key = a.name.name, value = a.value?.type === 'JSXExpressionContainer' ? a.value.expression : a.value;
      overridden.delete(key);
      if (key === 'as' || key === 'forwardedAs') { unknown('U_STYLED_AS', `<${name} ${key}> renders another element`); continue; }
      if (value === null || value === undefined) props.set(key, [{ v: true, choices: {} }]);
      else if (['StringLiteral', 'NumericLiteral', 'BooleanLiteral'].includes(value.type)) props.set(key, [{ v: value.value, choices: {} }]);
      else if (value.type === 'ConditionalExpression' && [value.consequent, value.alternate].every(e => ['StringLiteral', 'NumericLiteral', 'BooleanLiteral'].includes(e.type))) props.set(key, [true, false].map(on => ({ v: (on ? value.consequent : value.alternate).value, choices: choice(value.test, on) })));
      else {
        // evaluated in the component (its props, local consts, module tables and functions); a prop it reads stays a
        // symbol under this attribute's name; when any variant is Unknown, the expression is one symbol of its text
        const evaluated = componentEnv && evaluateExpression(value, sc, { ...componentEnv, theme, literalProps });
        if (evaluated?.length && !evaluated.some(r => isUnknownValue(r.v))) props.set(key, evaluated.map(r => { const sym = symbolInfo(r.v); return sym ? { v: symbolOf(sym.key, key, sym.negate), choices: r.choices } : r; }));
        else { const { key: cond, negate } = keyOf(value); props.set(key, [{ v: symbolOf(cond, key, negate), choices: {} }]); }
      }
    }
    // a key read but not given as an attribute comes through the spread: the component's prop of that name
    const evaluated = (props, maxVariants) => chain.map(d => evaluateStyled(d, props, { theme, literalProps, dynamicValues, dynamics, ignoredDynamics, keyframes, maxVariants }));
    let perDef = null;
    if (forwarded) {
      const given = props, excluded = forwarded, through = new Map(given);
      const carried = key => !excluded.has(key) && key !== 'children';
      through.get = key => given.has(key) && !(overridden.has(key) && carried(key)) ? given.get(key) : carried(key) ? [{ v: symbolOf(key, key), choices: {} }] : undefined;
      // evaluated within the budget: past maxStates variants of one component it stops (the product is not built)
      let spread = null;
      try { spread = evaluated(through, maxStates); } catch (e) { if (!(e instanceof TooManyVariants)) throw e; }
      // too many variants (many props read only for their values): the spread's props are read as absent
      if (!spread || spread.reduce((n, vs) => n * vs.length, 1) > maxStates) unknown('U_STYLED_PROPS', `<${name}>: the props its spread carries make more than ${maxStates} variants of its styles; they are read as absent`);
      else { perDef = spread; props = through; }
    }
    perDef ??= evaluated(props);
    let lists = [{ classes: [], choices: {} }];
    for (const [i, d] of chain.entries()) {
      const variants = perDef[i];
      for (const v of variants) for (const u of v.unknowns) unknown(u.code, u.message);
      lists = lists.flatMap(l => variants.map(v => {
        const choices = merge(l.choices, v.choices); if (!choices) return null;
        const cls = styledClass(d.name, v.text);
        if (!scBlocks.has(cls)) scBlocks.set(cls, { selector: `.${cls}`, text: v.text, origin: { file: d.mod.file, line: d.line, lines: v.lines, name: d.name } });
        return { classes: [...l.classes, cls], choices };
      }).filter(Boolean));
    }
    const base = chain[0].baseComponent;
    delete chain[0].baseComponent;
    if (!base) return { tag: chain[0].tag, baseClasses: chain.map(stableClass), scLists: lists, node, excluded };
    // styled(Component): that component rendered with these classes as its className, these children and props
    const inner = children(node.children).map(c => ({ html: c.html, choices: Object.fromEntries(Object.entries(c.choices).map(([k, v]) => [`${CALLER}${k}`, v])) }));
    const html = lists.flatMap(l => {
      const rendered = expandReact(base.mod.source, { component: base.name, file: base.mod.file, jsx, theme, resolveModule, dynamicValues, dynamics, ignoredDynamics, keyframes, maxStates, eachCounts, sourceLines,
        inject: { classes: [...chain.map(stableClass).flatMap((c, i) => [c, l.classes[i]])], children: inner, props, blocks: scBlocks, baseCSS, prefix: `${chain[0].base}` } });
      for (const u of rendered.unknowns) unknown(u.code, `${chain[0].base}: ${u.message}`);
      for (const a of rendered.assumptions) assumptions.add(a);
      return rendered.states.map(st => { const choices = merge(l.choices, st.choices); return choices && { html: st.html, choices }; }).filter(Boolean);
    });
    return { html };
  }

  // An attribute value that is no markup: none, a string, or an expression whose values are all strings, numbers or booleans.
  const noMarkup = value => {
    if (!value || value.type === 'StringLiteral') return true;
    if (value.type !== 'JSXExpressionContainer') return false;
    const e = value.expression;
    if (e.type === 'JSXEmptyExpression' || e.type === 'TemplateLiteral' || e.type === 'NullLiteral') return true;
    const values = componentValue(e);
    return Boolean(values?.length) && values.every(r => r.v === null || ['string', 'number', 'boolean'].includes(typeof r.v));
  };
  // The contract written on a child component's tag (noshift in data-veriss), and the retired attributes on it: the
  // boundary carries them, for E_SCOPE_CONTRACT and E_CONTRACT_SYNTAX.
  const tagContract = node => node.openingElement.attributes.some(a => a.type === 'JSXAttribute' && a.name?.name === 'data-veriss' && declaresNoshift(a.value?.type === 'StringLiteral' ? a.value.value : a.value?.expression?.type === 'StringLiteral' ? a.value.expression.value : undefined)) ? 'noshift' : undefined;
  const tagRetired = node => retiredOn(node.openingElement.attributes.map(a => a.name?.name));
  function element(node) {
    const name = node.openingElement.name;
    // items: <min>..<max> in its data-veriss attribute bounds the .map() that is its whole content.
    const verissAttr = node.openingElement.attributes.find(a => a.type === 'JSXAttribute' && a.name?.name === 'data-veriss' && a.value?.type === 'StringLiteral');
    const items = authoredItems(verissAttr?.value.value);
    if (items) {
      const content = node.children.filter(c => !(c.type === 'JSXText' && !c.value.trim()));
      const call = content.length === 1 && content[0].type === 'JSXExpressionContainer' ? content[0].expression : null;
      if (call?.type === 'CallExpression' && call.callee.type === 'MemberExpression' && call.callee.property.name === 'map') mapItems.set(call, items);
      else templateErrors.push(itemsMisplaced(name.type === 'JSXIdentifier' ? name.name : text(name), items, '.map()', pos(node.loc)?.line));
    }
    let tag = name.type === 'JSXIdentifier' ? name.name : text(name), baseClasses = [], scLists = null, scExcluded = null;
    const written = tag;
    if (flowNames.has(tag)) return flow(node, flowNames.get(tag));
    const scTag = /^[A-Z]/.test(tag) ? styledTag(sc, tag) : null;
    if (scTag?.kind === 'missing') { unknown('U_REACT_COMPONENT', `child component <${tag}>: ${scTag.message}`); return [{ html: boundary('component', tag), choices: {} }]; }
    if (scTag) {
      const r = styledElement(tag, node, scTag.def);
      if (!r) return [{ html: boundary('component', tag), choices: {} }];
      if (r.html) return r.html;
      ({ tag, baseClasses, scLists, node, excluded: scExcluded } = r);
      for (const c of baseClasses) scOwned.add(c);
    } else if (styled.has(tag)) { baseClasses = [styled.get(tag).className]; tag = styled.get(tag).tag; }
    else if (tag === 'Fragment' || tag === 'React.Fragment') return children(node.children);
    // createGlobalStyle renders no element; its CSS applies to the whole page, outside this component (E_SCOPE_ESCAPE).
    // That CSS is not applied in the analysis (Unknown): it styles the page, not only this component.
    else if (globalStyles.has(tag)) {
      if (!globalEscapes.some(e => e.selector === `<${tag}>`)) globalEscapes.push({ selector: `<${tag}>`, message: `<${tag}> is a createGlobalStyle: its CSS applies to the whole page, not only to this component's elements. Put page-wide styles in the page's stylesheet, and style this component's elements through its own styled components` });
      unknown('U_STYLED_GLOBAL', `<${tag}> (createGlobalStyle) styles the whole page; its CSS is not applied in this analysis`);
      return [{ html: '', choices: {} }];
    }
    // (Markup passed in another prop, a render prop or a named slot, is rendered where the child places it, which its
    // summary did not see: the tag stays Unknown below. So is a prop whose value may be markup: one that reads a prop, a
    // variable holding an element or a function, as the analysis cannot show it is a string or a number.)
    else if (summarizedNames.has(tag) && !shadowed(tag) && !node.openingElement.attributes.some(a => a.type === 'JSXSpreadAttribute' || ['className', 'class', 'classList', 'style', 'children'].includes(a.name?.name)
      || (a.name?.name !== 'key' && !noMarkup(a.value)))) {
      // A child with a summary is its tag; the children passed follow it between markers, rendered here in this
      // component's states, and are checked at the width of the child's slot. (A class, a style or a spread given on
      // the tag may land on the child's root, which its summary was made without: the tag is Unknown below.)
      const mark = [{ html: boundary('component', tag, tagContract(node), [], tagRetired(node), node.loc ? pos(node.loc).line : undefined), choices: {} }];
      if (!node.children.some(c => c.type !== 'JSXText' || c.value.trim())) return mark;
      const id = passedIds++;
      return product([mark, [{ html: `<!--isle-children:${id}-->`, choices: {} }], children(node.children), [{ html: `<!--/isle-children:${id}-->`, choices: {} }]], limit);
    }
    else if (/^[A-Z]/.test(tag) || tag.includes('.')) { unknown('U_REACT_COMPONENT', `child component <${tag}>: its markup is analysed with that component, not here`); return [{ html: boundary('component', tag, tagContract(node), [], tagRetired(node), undefined, { unsummarized: true }), choices: {} }]; }
    let classLists = [{ classes: [], choices: {} }], refLists = null;
    // Solid 2.0 writes class for any class value but a literal false, empty when no class is on (class="")
    let classWritten = false;
    const statics = [], attrLists = [];
    // The sizing attributes of an img, video, source or iframe bound at run time, named in veriss's reserved
    // data-veriss-dynamic attribute: their size may be declared there, so an undeclared size is Unknown, not an error.
    const bound = [], bind = (t, name) => { if (['img', 'video', 'source', 'iframe'].includes(t) && ['width', 'height', 'style'].includes(name) && !bound.includes(name)) bound.push(name); };
    for (const a of node.openingElement.attributes) {
      if (a.type === 'JSXSpreadAttribute') {
        if (a.argument.type === 'CallExpression' && text(a.argument.callee) === 'stylex.props') {
          refLists = a.argument.arguments.reduce((acc, arg) => acc.flatMap(l => refVariants(arg).map(r => { const choices = merge(l.choices, r.choices); return choices && { refs: [...l.refs, ...r.refs], choices }; }).filter(Boolean)), refLists ?? [{ refs: [], choices: {} }]);
        } else if (inject && a.argument.type === 'Identifier' && (a.argument.name === restName || a.argument.name === propsName)) {
          // the wrapper's props passed on: its className joins this element's classes (unless destructured out of rest)
          if (a.argument.name === propsName || !destructuredNames.has('className')) classLists = classLists.map(l => ({ ...l, classes: [...l.classes, ...inject.classes] }));
          assumptions.add(`props spread onto <${tag}> carry the styled wrapper's className; other props are not rendered as attributes`);
        } else unknown('U_REACT_SPREAD', `<${tag}> spreads ${text(a.argument)}; its attributes are not known`);
        continue;
      }
      let key = a.name.type === 'JSXNamespacedName' ? `${a.name.namespace.name}:${a.name.name.name}` : a.name.name;
      // (Solid 1.x read className and htmlFor as class and for; 2.0 does not)
      if (solid2 && (['classList', 'className', 'htmlFor'].includes(key) || /^(?:attr|bool|use):/.test(key))) {
        unknown('U_REACT_REMOVED_API', `<${tag} ${key}> is Solid 1.x's, not 2.0's: 2.0 writes it as an attribute named ${key}${{ classList: ' (class={{…}} toggles classes)', className: ' (class sets the classes)', htmlFor: ' (for names the control)' }[key] ?? (key.startsWith('use:') ? ' (ref={directive(…)} applies a directive)' : '')}`);
        continue;
      }
      if (solid) {
        // on:/oncapture: listeners, use: directives and prop: properties are no attributes; attr:x is the attribute x
        if (/^(?:on|oncapture|use|prop):/.test(key) || (/^on/.test(key) && a.value?.type === 'JSXExpressionContainer')) continue;
        // bool:x is present while its value is truthy (no value written), absent otherwise
        if (key.startsWith('bool:')) {
          const name = key.slice(5), value = a.value?.type === 'JSXExpressionContainer' ? a.value.expression : a.value;
          const known = value ? literalTruth(value) : true;
          if (known !== undefined) { if (known) statics.push(` ${name}`); }
          else attrLists.push([true, false].map(v => ({ html: v ? ` ${name}` : '', choices: choice(value, v) })));
          continue;
        }
        if (key.startsWith('attr:')) key = key.slice(5);
        if (['innerHTML', 'textContent', 'innerText'].includes(key)) { unknown('U_REACT_HTML', `<${tag} ${key}> replaces its content with what is not known statically`); continue; }
      }
      // a styled component's transient props ($x) style it and never reach the DOM
      if (scLists && (key.startsWith('$') || key === 'as' || key === 'forwardedAs')) continue;
      // and the names its shouldForwardProp keeps off the DOM
      if (scExcluded?.has(key)) continue;
      // a prop that is not an attribute here (React writes it, or warns about it)
      const leakKey = a.loc ? `${pos(a.loc).line}:${pos(a.loc).column}:${key}` : null;
      if (!solid && leakKey && !propLeaks.has(leakKey)) {
        const v = a.value === null ? true : a.value?.type === 'StringLiteral' ? a.value.value : a.value?.type === 'JSXExpressionContainer' && ['StringLiteral', 'NumericLiteral', 'BooleanLiteral'].includes(a.value.expression.type) ? a.value.expression.value : undefined;
        const leak = propLeak(tag, key, v);
        if (leak) propLeaks.set(leakKey, { code: 'W_REACT_PROP_LEAK', severity: 'warning', prop: key, kind: leak.kind, tag, ...(scLists ? { component: written } : {}), line: pos(a.loc).line, column: pos(a.loc).column + 1, message: leakMessage(tag, key, v, leak, scLists ? written : null) });
      }
      // React writes checked only on <input> and selected only on <option> (a property elsewhere, no attribute)
      if ((key === 'checked' && tag !== 'input') || (key === 'selected' && tag !== 'option')) continue;
      if (/^on[A-Z]/.test(key) || ['key', 'ref', 'children', 'dangerouslySetInnerHTML'].includes(key)) { if (key === 'dangerouslySetInnerHTML') unknown('U_REACT_HTML', 'dangerouslySetInnerHTML inserts markup that is not known statically'); continue; }
      const value = a.value?.type === 'JSXExpressionContainer' ? a.value.expression : a.value;
      if (solid && key === 'classList') {
        // { name: condition }: each name (several when it has spaces) is present while its condition holds
        // a computed key ([pinned]) names the classes its value is when that is known statically (a css`` class, a constant)
        if (value?.type !== 'ObjectExpression' || value.properties.some(p => p.type !== 'ObjectProperty' || !keyClasses(p))) { unknown('U_REACT_DYNAMIC_CLASS', `<${tag} classList${value ? `={${text(value)}}` : ''}> is not an object literal of class names`); continue; }
        // a class in more than one key: Solid's SSR adds it per key in order, its DOM output toggles it per key; which wins
        // is not modeled
        const named = value.properties.flatMap(keyClasses);
        if (new Set(named).size !== named.length) { unknown('U_REACT_DYNAMIC_CLASS', `<${tag} classList={${text(value)}}> names a class in more than one key`); continue; }
        for (const p of value.properties) {
          const names = keyClasses(p), v = p.value;
          const known = literalTruth(v), on = known !== undefined ? [known] : [true, false];
          classLists = classLists.flatMap(l => on.map(o => { const choices = known !== undefined ? l.choices : merge(l.choices, choice(v, o)); return choices && { classes: o ? [...l.classes, ...names] : l.classes, choices }; })).filter(Boolean);
          if (classLists.length > maxStates) { limit.onLimit(maxStates); classLists = classLists.slice(0, maxStates); }
        }
        continue;
      }
      if (solid2 && key === 'class' && !(value?.type === 'BooleanLiteral' && !value.value)) classWritten = true;
      if (key === 'className' || (solid && key === 'class')) { const variants = classVariants(value); classLists = classLists.flatMap(l => variants.map(v => { const choices = merge(l.choices, v.choices); return choices && { classes: [...l.classes, ...v.classes], choices }; })).filter(Boolean); continue; }
      if (key === 'style' && solid) {
        // Solid writes a style object's properties as given (setProperty): no camelCase conversion, no px on numbers
        const obj = value?.type === 'StringLiteral' ? value.value : literal(value);
        if (typeof obj === 'string') statics.push(` style="${escapeAttr(obj)}"`);
        else if (obj && typeof obj === 'object') statics.push(` style="${escapeAttr(Object.entries(obj).filter(([, v]) => v !== null && v !== undefined).map(([p, v]) => `${p}: ${v}`).join('; '))}"`);
        else { unknown('U_REACT_DYNAMIC_STYLE', `<${tag}> has a dynamic style={${text(value)}}`); bind(tag, 'style'); }
        continue;
      }
      if (key === 'style') {
        const obj = literal(value);
        if (obj && typeof obj === 'object') statics.push(` style="${escapeAttr(Object.entries(obj).filter(([, v]) => v !== null).map(([p, v]) => `${kebab(p)}: ${cssValue(p, v)}`).join('; '))}"`);
        else { unknown('U_REACT_DYNAMIC_STYLE', `<${tag}> has a dynamic style={${text(value)}}`); bind(tag, 'style'); }
        continue;
      }
      // size, span, cols, rows: React writes them only for a number of at least 1 ('medium', '8px', 0 are dropped); a
      // value the component determines (a literal, a literal-union prop, a module table) decides it per state
      if (!solid && ['size', 'span', 'cols', 'rows'].includes(key)) {
        const shown = v => typeof v !== 'boolean' && v !== null && v !== undefined && v !== '' && !Number.isNaN(Number(v)) && Number(v) >= 1;
        const known = value === null ? [{ v: true, choices: {} }] : staticVariants(value);
        if (known) { attrLists.push(known.map(r => ({ html: shown(r.v) ? ` ${attrName(key)}="${escapeAttr(String(r.v))}"` : '', choices: r.choices }))); continue; }
      }
      if (value === null) { statics.push(` ${attrName(key)}`); continue; }
      if (value.type === 'StringLiteral' || value.type === 'NumericLiteral') { statics.push(` ${attrName(key)}="${escapeAttr(String(value.value))}"`); continue; }
      // Solid 2.0 writes any attribute given true as present and empty, and leaves out one given false, null or undefined
      // (aria-expanded={true} is aria-expanded="", not "true")
      if (solid2 && (value.type === 'BooleanLiteral' || value.type === 'NullLiteral' || (value.type === 'Identifier' && value.name === 'undefined'))) { if (value.value === true) statics.push(` ${attrName(key)}`); continue; }
      if (value.type === 'BooleanLiteral') { if (value.value) statics.push(` ${attrName(key)}${/^(?:aria|data)-/.test(key) ? '="true"' : ''}`); else if (/^(?:aria|data)-/.test(key)) statics.push(` ${attrName(key)}="false"`); continue; }
      if (value.type === 'ConditionalExpression' && [value.consequent, value.alternate].every(e => ['StringLiteral', 'NumericLiteral'].includes(e.type))) {
        attrLists.push([true, false].map(v => ({ html: ` ${attrName(key)}="${escapeAttr(String((v ? value.consequent : value.alternate).value))}"`, choices: choice(value.test, v) })));
        continue;
      }
      // A boolean expression (a comparison or a negation): an aria-/data- attribute renders "true" or "false", a boolean
      // HTML attribute is present or absent; each value is a state on the condition (shared with classes on it).
      const booleanValued = (value.type === 'BinaryExpression' && ['===', '!==', '==', '!=', '<', '>', '<=', '>='].includes(value.operator)) || (value.type === 'UnaryExpression' && value.operator === '!');
      const booleanAttrs = ['disabled', 'checked', 'hidden', 'required', 'readOnly', 'open', 'inert', 'selected', 'multiple', 'autoFocus'];
      // a boolean HTML attribute given a prop or a variable (disabled={disabled}) is present when it is truthy
      const truthy = booleanAttrs.includes(key) && ['Identifier', 'MemberExpression', 'OptionalMemberExpression', 'LogicalExpression'].includes(value.type);
      if (solid2 && booleanValued) { attrLists.push([true, false].map(v => ({ html: v ? ` ${attrName(key)}` : '', choices: choice(value, v) }))); continue; }
      // (a prop or a variable may be a string, written as the value, or false, null or undefined, which 2.0 leaves out)
      if (solid2 && !truthy && ['Identifier', 'MemberExpression', 'OptionalMemberExpression'].includes(value.type)) {
        assumptions.add(`dynamic attribute ${key} on <${tag}> is rendered with a non-empty placeholder value, or left out when its value is falsy`);
        attrLists.push([true, false].map(v => ({ html: v ? ` ${attrName(key)}="dynamic"` : '', choices: choice(value, v) })));
        bind(tag, attrName(key));
        continue;
      }
      if ((booleanValued && (/^(?:aria|data)-/.test(key) || booleanAttrs.includes(key))) || truthy) {
        attrLists.push([true, false].map(v => ({ html: /^(?:aria|data)-/.test(key) && !solid2 ? ` ${attrName(key)}="${v}"` : v ? ` ${attrName(key)}` : '', choices: choice(value, v) })));
        continue;
      }
      assumptions.add(`dynamic attribute ${key} on <${tag}> is rendered with a non-empty placeholder value`);
      statics.push(` ${attrName(key)}="dynamic"`);
      bind(tag, attrName(key));
    }
    if (bound.length) statics.push(` data-veriss-dynamic="${bound.join(' ')}"`);
    const own = [];
    for (const c of classLists) for (const r of refLists ?? [null]) for (const at of product(attrLists)) for (const s of scLists ?? [null]) {
      let choices = merge(c.choices, at.choices); if (r) choices = choices && merge(choices, r.choices); if (s) choices = choices && merge(choices, s.choices); if (!choices) continue;
      const list = [...baseClasses, ...(s ? s.classes : []), ...c.classes, ...(r ? [stylexClass(r.refs)] : [])];
      own.push({ open: `<${tag}${list.length || classWritten ? ` class="${escapeAttr(list.join(' '))}"` : ''}${statics.join('')}${at.html}${sourceLines ? ` data-veriss-src-line="${pos(node.loc).line}"` : ''}>`, choices });
    }
    const inner = voidTags.has(tag) ? empty : children(node.children);
    const out = [];
    for (const o of own) for (const i of inner) { const choices = merge(o.choices, i.choices); if (choices) out.push({ html: `${o.open}${voidTags.has(tag) ? '' : `${i.html}</${tag}>`}`, choices }); }
    return out;
  }

  // Solid's control flow components (imported from solid-js): their branches are states.
  function flow(node, kind) {
    const prop = name => { const a = node.openingElement.attributes.find(a => a.type === 'JSXAttribute' && a.name?.name === name); return a ? (a.value?.type === 'JSXExpressionContainer' ? a.value.expression : a.value ?? { type: 'BooleanLiteral', value: true }) : undefined; };
    // (a function fallback, as Errored's (error, reset) => JSX, renders what it returns)
    const fallback = () => { const f = prop('fallback'); if (f === undefined) return empty; if (['ArrowFunctionExpression', 'FunctionExpression'].includes(f.type)) { const body = fnBody(f); if (!body) { unknown('U_REACT_EXPRESSION', `<${kind}>: its fallback function does more than return JSX; it is not modeled`); return empty; } return expression(body.type === 'ParenthesizedExpression' ? body.expression : body); } return expression(f); };
    // a function child's returned JSX: an expression body, or a block that is only const declarations and one return
    // (any other statement may return something else: not modeled)
    const fnBody = fn => fn.body.type !== 'BlockStatement' ? fn.body
      : fn.body.body.every((st, i, all) => i === all.length - 1 ? st.type === 'ReturnStatement' : st.type === 'VariableDeclaration' && st.kind === 'const')
        // (bindings the returned JSX reads are not evaluated in the callback's scope: not modeled)
        && !readsNames(fn.body.body.at(-1)?.argument, new Set(fn.body.body.slice(0, -1).flatMap(st => st.declarations.flatMap(d => patternNames(d.id))))) ? fn.body.body.at(-1)?.argument : null;
    // the children: JSX, or one function child ((item) => JSX), whose returned JSX is what renders
    const content = (of = node) => {
      const fns = of.children.filter(c => c.type === 'JSXExpressionContainer' && ['ArrowFunctionExpression', 'FunctionExpression'].includes(c.expression.type));
      if (!fns.length) return children(of.children);
      const body = fnBody(fns[0].expression);
      if (fns.length > 1 || !body) { unknown('U_REACT_EXPRESSION', `<${of.openingElement.name.name}>: its function child does more than return JSX (statements other than const and one return); it is not modeled`); return empty; }
      return expression(body.type === 'ParenthesizedExpression' ? body.expression : body);
    };
    // a when known statically (a literal) keeps or drops the branch; otherwise it is a condition
    const when = (list, test, held) => { const known = literalTruth(test); return known !== undefined ? (known === held ? list : []) : list.map(v => ({ html: v.html, choices: merge(v.choices, choice(test, held)) })).filter(v => v.choices); };
    // The child of a list is repeated as one markup, which every item shares: its index (the function child's parameter
    // at that position) may be read only where the markup does not depend on it: in a text child that renders no element
    // and chooses nothing ({i()}, {`#${i()}`}: placeholder text), in a handler or a ref (onClick, on:, ref, use:,
    // prop:), or as a property name (item.index). Read elsewhere (i() === 0, a class or an attribute on it), the items
    // differ by their index, which no one state of the list has. (An item's own values are the recorded assumption
    // that all items take the same branch.)
    const indexAsText = at => {
      const fn = node.children.find(c => c.type === 'JSXExpressionContainer' && ['ArrowFunctionExpression', 'FunctionExpression'].includes(c.expression.type))?.expression;
      const index = new Set(fn?.params[at] ? patternNames(fn.params[at]) : []);
      if (!index.size) return true;
      // (in a text child, a call given the index, or an element of a list picked by it, may be elements that differ per
      // item: only the index's own call i(), and String(…) / Number(…) of it, are text)
      const readsIndex = e => [...nodesOf(e)].some(n => n.type === 'Identifier' && index.has(n.name));
      const indexCall = n => n.type === 'CallExpression' && !n.arguments.length && n.callee.type === 'Identifier' && index.has(n.callee.name);
      const chooses = e => [...nodesOf(e)].some(n => ['JSXElement', 'JSXFragment', 'ConditionalExpression', 'LogicalExpression'].includes(n.type)
        || (['CallExpression', 'OptionalCallExpression'].includes(n.type) && !indexCall(n) && !(n.callee.type === 'Identifier' && ['String', 'Number'].includes(n.callee.name)) && readsIndex(n))
        || (['MemberExpression', 'OptionalMemberExpression'].includes(n.type) && n.computed && readsIndex(n.property)));
      // a handler (Solid's element reads any on… given an expression as one, as the attributes above), a directive, a
      // property or a ref
      const inert = n => n.type === 'JSXAttribute' && (n.name.type === 'JSXNamespacedName' ? /^(?:on|oncapture|use|prop)$/.test(n.name.namespace.name) : n.name.name === 'ref' || (/^on/.test(n.name.name) && n.value?.type === 'JSXExpressionContainer'));
      let read = false;
      const visit = (n, parent) => {
        if (read || !n || typeof n.type !== 'string') return;
        if (inert(n)) return;
        if (n.type === 'JSXExpressionContainer' && (parent?.type === 'JSXElement' || parent?.type === 'JSXFragment') && !chooses(n.expression)) return;
        if (n.type === 'Identifier' && index.has(n.name) && !(['MemberExpression', 'OptionalMemberExpression'].includes(parent?.type) && parent.property === n && !parent.computed) && !(parent?.type === 'ObjectProperty' && parent.key === n && !parent.computed)) { read = true; return; }
        for (const k of Object.keys(n)) {
          if (k === 'loc' || k === 'start' || k === 'end' || k === 'extra' || k.endsWith('Comments')) continue;
          const v = n[k];
          if (Array.isArray(v)) for (const c of v) visit(c, n); else if (v && typeof v === 'object') visit(v, n);
        }
      };
      visit(fn.body, null);
      if (!read) return true;
      unknown('U_REACT_EXPRESSION', `<${kind}>: its child reads the index ${[...index].join(', ')} where its markup depends on it, so the items differ; not modeled`);
      return false;
    };
    if (kind === 'Dynamic') { unknown('U_REACT_COMPONENT', '<Dynamic>: the component it renders is chosen at run time; its markup is not known here'); return [{ html: boundary('component', 'Dynamic'), choices: {} }]; }
    if (kind === 'Portal') { unknown('U_REACT_PORTAL', '<Portal>: its content is rendered elsewhere in the document, not here; it is not checked'); return empty; }
    if (kind === 'Index' && solid2) { unknown('U_REACT_REMOVED_API', '<Index> is Solid 1.x\'s, not 2.0\'s (<For keyed={false}>)'); return empty; }
    // Solid 2.0's boundaries: the children, or the fallback while something under them is pending (Loading) or has thrown
    // (Errored), each a state (#pending / #error, one per boundary). Reveal orders when its boundaries show their
    // content: its children.
    if (kind === 'Loading' || kind === 'Errored') {
      const key = `#${kind === 'Loading' ? 'pending' : 'error'} <${kind}> at ${pos(node.loc)?.line}:${pos(node.loc)?.column + 1}`;
      return [...content().map(v => ({ html: v.html, choices: merge(v.choices, choose(key, false)) })), ...fallback().map(v => ({ html: v.html, choices: merge(v.choices, choose(key, true)) }))].filter(v => v.choices);
    }
    // (collapsed hides the fallbacks after the first under the sequential order: a state the boundaries alone do not make.
    // order="sequential" / "together" only hold content back, so the boundaries' states include theirs.)
    if (kind === 'Reveal') {
      const collapsed = prop('collapsed');
      if (collapsed && literalTruth(collapsed) !== false) { unknown('U_REACT_EXPRESSION', '<Reveal collapsed>: which fallbacks it hides is not modeled'); return empty; }
      return children(node.children);
    }
    // Repeat count={n}: its children n times (a function child (index) => JSX), the fallback when n is 0
    if (kind === 'Repeat') {
      const count = prop('count');
      if (!count) { unknown('U_REACT_EXPRESSION', '<Repeat> without count'); return empty; }
      if (!indexAsText(0)) return empty;
      const item = content(), none = fallback();
      if (count.type === 'NumericLiteral') return count.value > 0 ? item.map(v => ({ html: v.html.repeat(count.value), choices: v.choices })) : none;
      const listKey = `#for ${keyOf(count).key}`;
      const { counts, assumption } = listItems(undefined, eachCounts, `<Repeat count={${text(count)}}>`);
      assumptions.add(assumption);
      return counts.flatMap(n => (n ? item.map(v => ({ html: v.html.repeat(n), choices: v.choices })) : none).map(v => ({ html: v.html, choices: merge(v.choices, choose(listKey, n)) }))).filter(v => v.choices);
    }
    if (kind === 'Show') {
      const test = prop('when');
      if (!test) { unknown('U_REACT_EXPRESSION', '<Show> without when'); return empty; }
      return [...when(content(), test, true), ...when(fallback(), test, false)];
    }
    if (kind === 'For' || kind === 'Index') {
      const each = prop('each');
      if (!each) { unknown('U_REACT_EXPRESSION', `<${kind}> without each`); return empty; }
      if (!indexAsText(1)) return empty;
      const { key } = keyOf(each), listKey = `#for ${key}`;
      const { counts, assumption } = listItems(undefined, eachCounts, `<${kind} each={${text(each)}}>`);
      assumptions.add(assumption);
      const item = content(), none = fallback();
      return counts.flatMap(n => (n ? item.map(v => ({ html: v.html.repeat(n), choices: v.choices })) : none).map(v => ({ html: v.html, choices: merge(v.choices, choose(listKey, n)) }))).filter(v => v.choices);
    }
    if (kind === 'Switch') {
      // the first Match whose when holds renders; none: the fallback
      const matches = node.children.filter(c => !(c.type === 'JSXText' && !c.value.trim()));
      if (matches.some(c => c.type !== 'JSXElement' || flowNames.get(c.openingElement.name.name) !== 'Match')) { unknown('U_REACT_EXPRESSION', '<Switch> has children other than <Match>'); return empty; }
      const tests = matches.map(m => m.openingElement.attributes.find(a => a.type === 'JSXAttribute' && a.name?.name === 'when')?.value?.expression);
      if (tests.some(t => !t)) { unknown('U_REACT_EXPRESSION', '<Match> without when'); return empty; }
      const out = [];
      matches.forEach((m, i) => {
        let list = when(content(m), tests[i], true);
        for (const t of tests.slice(0, i)) list = when(list, t, false);
        out.push(...list);
      });
      let none = fallback();
      for (const t of tests) none = when(none, t, false);
      return [...out, ...none];
    }
    unknown('U_REACT_EXPRESSION', `<${kind}> outside its parent component`);
    return empty;
  }

  // A JSX child expression.
  function expression(node) {
    if (!node || node.type === 'JSXEmptyExpression' || node.type === 'NullLiteral' || node.type === 'BooleanLiteral' || (node.type === 'Identifier' && node.name === 'undefined')) return empty;
    if (node.type === 'JSXElement') return element(node);
    if (node.type === 'JSXFragment') return children(node.children);
    if (node.type === 'StringLiteral' || node.type === 'NumericLiteral') return [{ html: escapeText(String(node.value)), choices: {} }];
    if (node.type === 'LogicalExpression' && node.operator === '&&') return [...expression(node.right).map(v => ({ html: v.html, choices: merge(v.choices, choice(node.left, true)) })), { html: '', choices: choice(node.left, false) }].filter(v => v.choices);
    if (node.type === 'ConditionalExpression') return [...expression(node.consequent).map(v => ({ html: v.html, choices: merge(v.choices, choice(node.test, true)) })), ...expression(node.alternate).map(v => ({ html: v.html, choices: merge(v.choices, choice(node.test, false)) }))].filter(v => v.choices);
    if (node.type === 'CallExpression' && node.callee.type === 'MemberExpression' && node.callee.property.name === 'map') {
      const cb = node.arguments[0], body = cb?.body?.type === 'BlockStatement' ? cb.body.body.find(s => s.type === 'ReturnStatement')?.argument : cb?.body;
      if (!body) { unknown('U_REACT_MAP', `${text(node)}: the map callback does not return JSX directly`); return empty; }
      const key = `#map ${text(node.callee.object)}`;
      const items = mapItems.get(node), { counts, assumption } = listItems(items, eachCounts, items ? `${text(node.callee.object)}.map()` : '.map()');
      assumptions.add(assumption);
      const item = expression(body);
      return counts.flatMap(n => item.map(v => ({ html: v.html.repeat(n), choices: merge(v.choices, choose(key, n)) }))).filter(v => v.choices);
    }
    // {children} / {props.children}: what the caller passes, assumed to be text but marked as the caller's content.
    const literalName = node.type === 'Identifier' ? node.name : node.type === 'MemberExpression' && !node.computed && propsName && node.object.type === 'Identifier' && node.object.name === propsName ? node.property.name : null;
    if (node.type === 'Identifier' && defaultProps.has(node.name)) return [{ html: escapeText(String(defaultProps.get(node.name))), choices: choose(`${node.name} given`, false) }, { html: '…', choices: choose(`${node.name} given`, true) }];
    if (inject && literalName === 'children') return inject.children;
    // The caller's markup (ADR-0031 stage 3): a slot with no size of its own, read by adapter-core (an OBLIGATION, or
    // U_LAYOUT_SLOT_SIZE where its width depends on what is passed), not placeholder text of a guessed size.
    if (literalName === 'children' && !literalProps.has('children') && !(node.type === 'Identifier' && defaultProps.has('children'))) return [{ html: boundary('slot', 'children', undefined, [], [], node.loc ? pos(node.loc).line : undefined), choices: {} }];
    if (literalName && literalProps.has(literalName)) return literalProps.get(literalName).map(value => ({ html: escapeText(String(value)), choices: choose(literalName, value) }));
    // A value from outside (a prop, a call) may be elements the caller passes (an icon, a list): placeholder text for the
    // layout, marked as the caller's content so selectors that may style it are not judged on what is not seen.
    if (literalName && textProps.has(literalName)) { assumptions.add('{expression} text is placeholder text; its size comes from the box contracts'); return [{ html: '…', choices: {} }]; }
    if (['Identifier', 'MemberExpression', 'CallExpression', 'OptionalMemberExpression', 'OptionalCallExpression'].includes(node.type)) { assumptions.add('{expression} text is placeholder text; its size comes from the box contracts'); return [{ html: `…${boundary('children')}`, choices: {} }]; }
    if (node.type === 'TemplateLiteral') { assumptions.add('{expression} text is placeholder text; its size comes from the box contracts'); return [{ html: '…', choices: {} }]; }
    unknown('U_REACT_EXPRESSION', `the JSX child {${text(node)}} is not modeled`);
    return empty;
  }

  // JSX text follows React's whitespace rules: lines are trimmed and blank lines dropped.
  const jsxText = raw => { if (!/\n/.test(raw)) return raw; const lines = raw.split(/\r?\n/).map((l, i, all) => i === 0 ? l.trimEnd() : i === all.length - 1 ? l.trimStart() : l.trim()).filter(Boolean); return lines.join(' '); };
  // Each child is a node of its own in React's DOM: two text children next to each other are two text nodes, which
  // react-dom/server separates with <!-- --> (as here). Text of several text nodes breaks lines as several text items
  // (kerning at a break, the text contract's edgeContract).
  const childSeparator = '\u0000';
  const separate = html => html.replace(/\u0000+/g, (run, at) => { const before = html[at - 1], after = html[at + run.length]; return before && after && !'>\u0000'.includes(before) && after !== '<' ? '<!-- -->' : ''; });
  function children(nodes) {
    return product((nodes ?? []).map((n, k) => { const list = n.type === 'JSXText' ? [{ html: escapeText(jsxText(n.value)), choices: {} }] : n.type === 'JSXExpressionContainer' ? expression(n.expression) : n.type === 'JSXElement' ? element(n) : n.type === 'JSXFragment' ? children(n.children) : empty; return k ? list.map(v => ({ ...v, html: childSeparator + v.html })) : list; }), limit).map(v => ({ ...v, html: separate(v.html) }));
  }

  // The component: the named one, else the default export; its returned JSX.
  const functions = [];
  // forwardRef(fn) / memo(fn) (React.-qualified or not) wrap the component; `x as T` and `x!` are only types.
  // The props type may be given there instead of on the parameter: forwardRef<Ref, Props>(…), memo<Props>(…).
  const typeArgs = node => (node.typeArguments ?? node.typeParameters)?.params ?? [];
  const unwrapComponent = (node, found = {}) => {
    while (node && ['TSAsExpression', 'TSSatisfiesExpression', 'TSNonNullExpression', 'ParenthesizedExpression'].includes(node.type)) node = node.expression;
    const m = node?.type === 'CallExpression' && /^(?:React\.)?(forwardRef|memo)$/.exec(text(node.callee));
    if (m) { found.propsType ??= typeArgs(node)[m[1] === 'forwardRef' ? 1 : 0]; return unwrapComponent(node.arguments[0], found); }
    return node;
  };
  // const C: React.FC<Props> = …  (FC, VFC, FunctionComponent; React.-qualified or not)
  const declaredProps = id => { const t = id?.typeAnnotation?.typeAnnotation; return t?.type === 'TSTypeReference' && (solid ? /^(?:Component|ParentComponent|VoidComponent|FlowComponent)$/ : /^(?:React\.)?(?:FC|VFC|FunctionComponent)$/).test(text(t.typeName)) ? typeArgs(t)[0] : undefined; };
  const visitFn = (name, fn, propsType) => { const found = {}; fn = unwrapComponent(fn, found); if (fn && ['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression'].includes(fn.type)) functions.push({ name, fn, propsType: found.propsType ?? propsType }); };
  for (const stmt of ast.program.body) {
    const defaultDecl = stmt.type === 'ExportDefaultDeclaration' ? unwrapComponent(stmt.declaration) : null;
    // visited from the declaration itself, so a wrapper's props type (forwardRef<Ref, Props>) is kept
    if (defaultDecl && defaultDecl.type !== 'Identifier') visitFn('default', stmt.declaration);
    if (defaultDecl?.type === 'Identifier') functions.push({ name: 'default', ref: defaultDecl.name });
    const decl = stmt.type === 'ExportNamedDeclaration' ? stmt.declaration : stmt;
    if (decl?.type === 'FunctionDeclaration') visitFn(decl.id.name, decl);
    if (decl?.type === 'VariableDeclaration') for (const d of decl.declarations) visitFn(d.id.name, d.init, declaredProps(d.id));
  }
  let target = component ? functions.find(f => f.name === component) : functions.find(f => f.name === 'default');
  if (target?.ref) target = functions.find(f => f.name === target.ref);
  // CSS module classes the module's other readers in this file read (another component, a helper): a rule for them that
  // matches nothing in this component is theirs, not unused
  const cmElsewhere = new Set();
  if (cm && target?.fn) for (const n of nodesOf(ast.program)) {
    if (n.start >= target.fn.start && n.end <= target.fn.end) continue;
    // (the import that binds a name is no read of it)
    if (ast.program.body.some(st => st.type === 'ImportDeclaration' && n.start >= st.start && n.end <= st.end)) continue;
    const read = (n.type === 'MemberExpression' || n.type === 'OptionalMemberExpression') && n.object.type === 'Identifier' && cmBindings.has(n.object.name) ? { b: cmBindings.get(n.object.name), key: !n.computed ? n.property.name : n.property.type === 'StringLiteral' ? n.property.value : null }
      : n.type === 'Identifier' && cmBindings.get(n.name)?.name !== 'default' && cmBindings.get(n.name)?.name !== '*' && cmBindings.has(n.name) ? { b: cmBindings.get(n.name), key: cmBindings.get(n.name).name } : null;
    const ex = read && cm.exports.get(cm.files.get(read.b.specifier));
    if (!ex) continue;
    // (a key not known statically may be any class of the module)
    for (const v of read.key === null ? Object.values(ex) : [ex[read.key]]) for (const c of String(v ?? '').split(/\s+/).filter(Boolean)) cmElsewhere.add(c);
  }
  if (!target) { unknown('U_REACT_COMPONENT_NOT_FOUND', `no component ${component ?? 'default export'} in the module`); return { states: [], css: '', unknowns, assumptions: [], dynamics }; }
  // The props' type: an inline type literal or a local type alias / interface.
  const param = target.fn.params?.[0];
  // Destructured without renaming ({ status }) or read as props.status.
  const local = param?.type === 'ObjectPattern' ? new Set(param.properties.filter(p => p.type === 'ObjectProperty' && p.key.type === 'Identifier' && p.value.type === 'Identifier' && p.key.name === p.value.name).map(p => p.key.name)) : null;
  // destructured with a literal default ({ size = 'medium' })
  const defaults = new Map((param?.type === 'ObjectPattern' ? param.properties : []).filter(p => p.type === 'ObjectProperty' && p.key.type === 'Identifier' && p.value.type === 'AssignmentPattern' && p.value.left.type === 'Identifier' && p.value.left.name === p.key.name && ['StringLiteral', 'NumericLiteral'].includes(p.value.right.type)).map(p => [p.key.name, p.value.right.value]));
  if (param?.type === 'Identifier') propsName = param.name;
  if (param?.type === 'ObjectPattern') restName = param.properties.find(p => p.type === 'RestElement')?.argument.name ?? null;
  destructuredNames = new Set(param?.type === 'ObjectPattern' ? param.properties.filter(p => p.type === 'ObjectProperty').map(p => p.key.name ?? p.key.value) : []);
  // Its members: from the annotation on the parameter or the wrapper, through aliases, interfaces (with extends) and
  // intersections, in this module or the modules it imports types from.
  const members = typeMembers(param?.typeAnnotation?.typeAnnotation ?? target.propsType, sc).filter(({ member: m }) => m.type === 'TSPropertySignature' && m.key?.type === 'Identifier');
  // Props typed as literal unions are a choice of their values: required ones, and optional ones with a default (which
  // is one of the values). An optional prop without a default may be absent and is left out.
  literalProps = new Map();
  for (const { member: m, mod } of members) {
    const name = m.key.name;
    if (!(propsName || local?.has(name) || defaults.has(name) || (restName && !destructuredNames.has(name)))) continue;
    if (m.optional && !defaults.has(name)) continue;
    const values = literalValues(m.typeAnnotation?.typeAnnotation, mod);
    if (values?.length && (!m.optional || values.includes(defaults.get(name)))) literalProps.set(name, values);
  }
  // props typed as strings or numbers (literals, unions of them, optional or not) are text, never the caller's elements
  textProps = new Set(members.filter(({ member: m, mod }) => isTextType(m.typeAnnotation?.typeAnnotation, mod)).map(({ member: m }) => m.key.name));
  // A prop with a literal default ({ label = 'Save changes' }): its default is a state of its own (the prop left out).
  for (const p of param?.type === 'ObjectPattern' ? param.properties : []) if (p.type === 'ObjectProperty' && p.key.type === 'Identifier' && p.value.type === 'AssignmentPattern' && p.value.left.type === 'Identifier' && p.value.left.name === p.key.name && ['StringLiteral', 'NumericLiteral'].includes(p.value.right.type) && !literalProps.has(p.key.name)) defaultProps.set(p.key.name, p.value.right.value);
  if (defaultProps.size) assumptions.add(`props with a literal default (${[...defaultProps.keys()].join(', ')}) are checked with that default and with placeholder text for any other value`);
  // The values an expression of the component takes, each with its choices (a literal-union prop expanded to its
  // values), or null when any is not known statically.
  staticVariants = node => {
    if (['StringLiteral', 'NumericLiteral', 'BooleanLiteral'].includes(node.type)) return [{ v: node.value, choices: {} }];
    if (!componentEnv) return null;
    // (at most maxStates values while it is evaluated: a sum of n conditions is 2^n)
    let values;
    try { values = evaluateExpression(node, sc, { ...componentEnv, theme, literalProps, maxVariants: maxStates }); }
    catch (e) { if (!(e instanceof TooManyVariants)) throw e; limit.onLimit(maxStates); return null; }
    const out = values.flatMap(r => {
      const sym = symbolInfo(r.v);
      if (!sym) return [r];
      const values = !sym.negate && literalProps.get(sym.key);
      return values ? values.map(x => { const choices = merge(r.choices, choose(sym.key, x)); return choices ? { v: x, choices } : null; }).filter(Boolean) : [{ v: r.v, choices: r.choices }];
    });
    return out.length && out.every(r => !isUnknownValue(r.v) && !symbolInfo(r.v) && (r.v === null || typeof r.v !== 'object')) ? out : null;
  };
  // The component's environment for expressions passed to styled elements: its props by name (symbols; literal unions
  // take their values when read) and the const / let bindings of its body before the return, in order.
  {
    const names = new Set([...(local ?? []), ...defaults.keys()]);
    const bindings = target.fn.body.type === 'BlockStatement' ? target.fn.body.body.filter(st => st.type === 'VariableDeclaration' && st.kind !== 'var').flatMap(st => st.declarations.filter(d => d.init).map(d => [d.id, d.init])) : [];
    // rendered by a styled wrapper: a prop it passed as literals is those values (under the wrapper's conditions, kept
    // apart as the caller's); a prop it passed as an expression stays this component's symbol, which the wrapper's
    // condition replaces once the states are known
    const propValue = n => {
      const given = inject?.props.get(n);
      if (!given || given.some(g => symbolInfo(g.v))) return [{ v: symbolOf(n, n), choices: {} }];
      return given.map(g => ({ v: g.v, choices: Object.fromEntries(Object.entries(g.choices).map(([k, v]) => [`${CALLER}${k}`, v])) }));
    };
    componentEnv = { scope: [...names].map(n => [n, propValue(n)]), bindings, ...(propsName ? { propsName, props: { get: propValue } } : {}) };
  }
  if (literalProps.size) assumptions.add(`text of props typed as literal unions (${[...literalProps.keys()].join(', ')}) is each of their values`);
  const body = target.fn.body.type === 'BlockStatement' ? target.fn.body.body.filter(s => s.type === 'ReturnStatement').at(-1)?.argument : target.fn.body;
  if (target.fn.body.type === 'BlockStatement' && target.fn.body.body.filter(s => s.type === 'ReturnStatement').length > 1) unknown('U_REACT_EARLY_RETURN', 'the component returns early; only its last return is modeled');
  // A comparison of a literal prop (status === 'Active', status !== 'Active') agrees with the prop's chosen value.
  const consistent = choices => literalChoicesAgree(choices, literalProps);
  let states = body ? expression(body.type === 'ParenthesizedExpression' ? body.expression : body).filter(v => consistent(v.choices)).map(v => ({ html: v.html.trim(), choices: v.choices })) : [];
  // Rendered by a styled wrapper: a condition on a prop the wrapper passed agrees with what it passed (a literal decides
  // it; an expression is the wrapper's own condition); other conditions are this component's, named apart.
  if (inject) states = states.flatMap(st => Object.entries(st.choices).reduce((acc, [key, held]) => acc.flatMap(a => {
    if (key.startsWith(CALLER)) { const choices = merge(a.choices, choose(key.slice(CALLER.length), held)); return choices ? [{ ...a, choices }] : []; }
    const given = inject.props.get(key);
    if (!given) { const choices = merge(a.choices, choose(`${inject.prefix}:${key}`, held)); return choices ? [{ ...a, choices }] : []; }
    return given.flatMap(g => {
      const sym = symbolInfo(g.v);
      const own = sym ? choose(sym.key, typeof held === 'boolean' ? held !== sym.negate : held) : null;
      if (!sym && (typeof held === 'boolean' ? Boolean(g.v) !== held : g.v !== held)) return [];
      const choices = merge(merge(a.choices, g.choices) ?? {}, own ?? {});
      return choices && merge(a.choices, g.choices) ? [{ ...a, choices }] : [];
    });
  }), [{ html: st.html, choices: {} }]));
  // Linaria's css is global: a class is unique to the component, but a nested selector's other compounds are not
  // pinned (E_SCOPE_REACHES); :global(…) reaches past the component (E_SCOPE_ESCAPE) and is unwrapped for the analysis.
  const linariaCSS = cssText.join('\n');
  // a component rendered by a styled wrapper leaves its blocks to the wrapper's expansion, which lowers them all once
  // only the variants some state renders (a variant whose choices no state keeps would be dead CSS of the analysis)
  const rendered = new Set(states.flatMap(st => [...st.html.matchAll(/ class="([^"]*)"/g)].flatMap(m => m[1].split(' '))));
  const live = [...scBlocks.entries()].filter(([cls]) => rendered.has(cls)).map(([, b]) => b);
  // (and every rule of the CSS modules: one no element matches is reported, W_CSS_SELECTOR_UNMATCHED)
  const blocks = inject ? [] : [...live, ...(cm?.blocks ?? [])];
  const lowered = blocks.length ? lowerNested(blocks) : null;
  const owned = [...(ve?.classes ?? []), ...(cm?.classes ?? []), ...linaria.values(), ...[...inlineClasses].filter(([, read]) => read).map(([c]) => c), ...[...styled.values()].map(v => v.className), ...scBlocks.keys(), ...scOwned];
  const scope = owned.length || globalEscapes.length ? { mode: 'global', owned, escapes: [...scopeEscapes(linariaCSS, ['global']), ...(cm?.escapes ?? []), ...globalEscapes] } : undefined;
  // styled-components keyframes`` rules (after the lowered rules, so their line map is unchanged)
  const keyframeRules = inject ? [] : [...keyframes].map(([name, text]) => `@keyframes ${name}{${text.replace(/\s*\n\s*/g, ' ').trim()}}`);
  const ownLinaria = linariaCSS.replace(/:global\(([^()]*)\)/g, '$1');
  // a component rendered by a styled wrapper hands its StyleX / Linaria CSS to the wrapper's expansion, which writes
  // each module's Linaria CSS and each StyleX class once (not again when they are its own)
  if (inject) { if (ownLinaria) baseCSS.set(`linaria ${file}`, ownLinaria); for (const [id, rule] of stylexRules) baseCSS.set(`stylex ${id}`, rule); }
  const fromBases = inject ? [] : [...baseCSS].filter(([key]) => key !== `linaria ${file}` && !stylexRules.has(key.replace(/^stylex /, ''))).map(([, rule]) => rule);
  const css = [...(ve?.css ? [ve.css] : []), ownLinaria, ...stylexRules.values(), ...fromBases, ...(lowered ? [lowered.css] : []), ...keyframeRules, ...(cm?.css ? [cm.css] : [])].join('\n');
  // the dynamic values the rendered CSS has (an evaluation dropped for too many variants registered its own too)
  if (ignoredDynamics.size && !inject) assumptions.add(`dynamic values ignored by options.dynamicValues (${[...ignoredDynamics].sort().join(', ')}): their declarations are left out and not checked`);
  const used = new Set([...css.matchAll(/-veriss-dynamic\((\d+)\)/g)].map(m => Number(m[1])));
  for (const [selector, line] of [...linariaLines]) { const plain = selector.replace(/:global\(([^()]*)\)/g, '$1'); if (!linariaLines.has(plain)) linariaLines.set(plain, line); }
  return { ...(ve ? { vanilla: ve.exports } : {}), states, css, unknowns, assumptions: [...assumptions], templateErrors, propLeaks: [...propLeaks.values()], dynamics: dynamics.filter(d => used.has(d.id)), ...(linariaLines.size ? { linariaLines } : {}), ...(scope ? { scope } : {}), ...(lowered ? { styleMap: lowered.map, styleCSS: lowered.css } : {}), ...(cm?.names.size ? { cssModuleNames: cm.names, cssModuleElsewhere: cmElsewhere } : {}) };
}

/**
 * Analyse every state of a React component.
 * @param {string} source the module
 * @param {object} options veriss options plus pageCSS, page, css (an external stylesheet for plain classNames),
 *   component, maxStates, eachCounts
 */
/** The modules a source imports (its import declarations; none when it does not parse). */
export function importSources(source) {
  try { return parse(source, { sourceType: 'module', plugins: ['jsx', 'typescript'] }).program.body.filter(st => st.type === 'ImportDeclaration').map(st => st.source.value); }
  catch { return []; }
}

// A file named from another's folder ('a/b/X.jsx' from 'a/Page.jsx' is 'b/X.jsx'); itself where they share no folder.
// (No node:path: the adapter runs in the browser too.)
const relativeTo = (from, to) => {
  const a = from.split('/').slice(0, -1), b = to.split('/');
  let i = 0;
  while (i < a.length && i < b.length - 1 && a[i] === b[i]) i++;
  return i === 0 ? to : [...a.slice(i).map(() => '..'), ...b.slice(i)].join('/');
};
// Without resolveModule, a CSS module is read next to the file that imports it (readCssModules); in a store it is read
// through the store, the rest is not resolved, as without one.
const nextToImporter = store => (specifier, importer) => {
  const path = globalThis.process?.getBuiltinModule?.('node:path');
  // (What a CSS module composes from may be any stylesheet.)
  if (!path || !(isCssModule(specifier) || isCssModule(importer ?? '')) || !/^\.\.?\//.test(specifier) || !importer || !path.isAbsolute(importer)) return null;
  const file = path.resolve(path.dirname(importer), specifier), source = store.read(file);
  return typeof source === 'string' ? { file, source } : null;
};
export function analyzeReact(source, { component, maxStates, eachCounts, sourceLines, theme, file, resolveModule, dynamicValues, jsx, lineMap, css = '', summaries, store, ...options } = {}) {
  // ADR-0031 stage 5: with the file, the components this one renders (its own functions, and its relative imports
  // through resolveModule) are summarized from the leaves, and each tag is checked by its child's summary. The plain
  // stylesheets the graph imports are the page's, before the stylesheet given (css). summaries (given, or false) skips
  // the graph. With store (ADR-0032), the modules are its inputs and the file checked is the source given: what a
  // module resolves to is read through it (resolveModule names the file; nodeModuleResolver({store}) reads the
  // candidates through it too, so a file created where it looks first is seen).
  if (file && summaries === undefined && store) {
    store.set(file, source);
    resolveModule = storeResolver(store, resolveModule ?? nextToImporter(store));
  }
  if (file && summaries === undefined) {
    const graph = reactModules(resolveModule ?? (() => null)), { sheets, missing, uncertain } = graph.stylesheets(file, source);
    const pageSheets = sheets.map(s => s.source).join('\n'), allCSS = pageSheets ? `${pageSheets}\n${css}` : css;
    const shared = { maxStates, eachCounts, sourceLines, theme, resolveModule, dynamicValues, jsx, ...options };
    const entry = { file, name: component ?? 'default' };
    // (a child's file is named relative to this one's folder: a message does not hold the absolute path)
    // (A child's summary is made from its component's part of the module (reactSlice), the source analyze is given; in a
    // store, by the analyze of the check that first made it, so a module given none is read through the store, not
    // this check's graph.)
    const sourceOf = store ? f => store.read(f) ?? graph.sourceOf(f) : f => graph.sourceOf(f) ?? source;
    const g = summarizeGraph({ entry, options: { ...options, css: allCSS }, label: f => relativeTo(file, f), nodeOf: (f, name) => graph.nodeOf(f, name, f === file ? source : undefined), store,
      variant: { maxStates, eachCounts, sourceLines, theme, dynamicValues, jsx }, slice: reactSlice, resolve: store ? resolveModule : undefined,
      analyze: (f, name, more, text) => { const { css: _css, ...rest } = more; return analyzeReact(typeof text === 'string' ? text : sourceOf(f), { ...shared, ...rest, component: name, file: f, css: allCSS }); } });
    const given = Object.fromEntries([...g.tags.get(g.entry)].filter(([, child]) => g.summaries.has(child)).map(([tag, child]) => [tag, g.summaries.get(child)]));
    const out = analyzeReact(source, { component, maxStates, eachCounts, sourceLines, theme, file, resolveModule, dynamicValues, jsx, lineMap, css: allCSS, summaries: given, ...options });
    if (missing.length) {
      out.unknowns = [...(out.unknowns ?? []), { code: 'U_REACT_STYLESHEET', message: `the stylesheets ${missing.join(', ')} are imported but not found: their rules are not applied` }];
      out.status = out.status === 'violated' ? out.status : 'unknown';
    }
    if (uncertain.length) {
      out.unknowns = [...(out.unknowns ?? []), { code: 'U_REACT_STYLESHEET', message: `the imports of type specifiers only from ${uncertain.join(', ')} bring stylesheets where the compiler keeps them (verbatimModuleSyntax) and none where it drops them: their rules are not applied` }];
      out.status = out.status === 'violated' ? out.status : 'unknown';
    }
    return out;
  }
  const summaryOf = summaries && typeof summaries === 'object' ? summaries : {};
  let expanded;
  // A syntax error (in the component, or in a module it imports: error.module) means it does not build: Babel's error
  // is the result, at 1-based line and column.
  try { expanded = expandReact(source, { component, maxStates, eachCounts, sourceLines, theme, file, resolveModule, dynamicValues, jsx, lineMap, summaries: Object.keys(summaryOf) }); }
  catch (error) {
    if (error?.code !== 'BABEL_PARSER_SYNTAX_ERROR' || !error.loc) throw error;
    return notCompiled([{ code: error.reasonCode, message: error.message.replace(/ \(\d+:\d+\)$/, ''), line: error.loc.line, column: error.loc.column + 1, ...(error.module ? { file: error.module } : {}) }]);
  }
  // An external stylesheet is the page's, not the component's: with a component scope it goes before the component CSS.
  const scoped = Boolean(expanded.scope && css);
  const pageCSS = scoped ? `${options.pageCSS ?? ''}\n${css}` : options.pageCSS ?? '';
  const componentCSS = scoped ? expanded.css : css + expanded.css;
  const report = analyzeStates({ ...expanded, css: componentCSS }, { ...options, pageCSS, summaries: summaryOf });
  // styled-components selectors are reported at their template lines, with the nesting edge they assume
  if (expanded.styleMap && report.selectors) {
    const all = expanded.scope ? `${pageCSS}\n${componentCSS}` : pageCSS + componentCSS;
    const offset = all.slice(0, all.lastIndexOf(expanded.styleCSS)).split('\n').length - 1;
    report.selectors = { ...report.selectors, warnings: relocateSelectorWarnings(report.selectors.warnings, expanded.styleMap, { offset }) };
  }
  // findings located in the styled CSS (CSS mistakes such as a shorthand conflict) are reported at the template lines
  if (expanded.styleMap) {
    const all = expanded.scope ? `${pageCSS}\n${componentCSS}` : pageCSS + componentCSS;
    const offset = all.slice(0, all.lastIndexOf(expanded.styleCSS)).split('\n').length - 1;
    report.findings = relocateFindings(report.findings, expanded.styleMap, { offset });
  }
  // Linaria selectors are reported at the line of the template rule that wrote them (the scope findings and the
  // selector usage name the generated class, .lx-form, which the source does not have).
  if (expanded.linariaLines) {
    const at = selector => expanded.linariaLines.get(String(selector ?? '').trim());
    report.findings = report.findings.map(f => /^E_SCOPE_/.test(f.code) && f.line === undefined && at(f.selector ?? f.box) ? { ...f, line: at(f.selector ?? f.box) } : f);
    if (report.selectors) report.selectors = { ...report.selectors, warnings: report.selectors.warnings.map(w => w.sourceLine === undefined && !w.nesting && at(w.selector) ? { ...w, sourceLine: at(w.selector) } : w) };
  }
  // A dynamic value that wins the cascade: said in terms of the template (where, what its value depends on) and of the
  // option that declares it.
  const byId = new Map(expanded.dynamics.map(d => [d.id, d]));
  report.findings = report.findings.map(f => {
    const id = f.code === 'E_LAYOUT_DYNAMIC_VALUE' && /-veriss-dynamic\((\d+)\)/.exec(f.message)?.[1];
    const d = id !== undefined && id !== false && byId.get(Number(id));
    return d ? { ...f, component: d.component, css: { file: d.file, line: d.line }, message: `${d.message}; it wins the cascade on ${f.box}, so the layout depends on it: declare its values as dynamicValues['${d.key}']` } : f;
  });
  // CSS module classes named as written in the module (.list, not the renamed .cm-List-list) in what is said
  if (expanded.cssModuleNames) {
    const scoped = new RegExp(`\\b(?:${[...expanded.cssModuleNames.keys()].sort((a, b) => b.length - a.length).map(c => c.replace(/[-]/g, '\\-')).join('|')})(?![\\w-])`, 'g');
    const plain = text => typeof text === 'string' ? text.replace(scoped, c => expanded.cssModuleNames.get(c)) : text;
    report.findings = report.findings.map(f => ({ ...f, message: plain(f.message) }));
    // (a module rule that matches nothing here but names a class another reader in the file reads is not reported)
    const theirs = w => w.code === 'W_CSS_SELECTOR_UNMATCHED' && [...String(w.selector).matchAll(/\.([\w-]+)/g)].some(m => expanded.cssModuleElsewhere.has(m[1]));
    if (report.selectors) report.selectors = { ...report.selectors, warnings: report.selectors.warnings.filter(w => !theirs(w)).map(w => ({ ...w, message: plain(w.message) })) };
  }
  // Props that leak to the DOM: at the JSX attribute, in every state (the attribute is the source's, whatever renders).
  for (const leak of expanded.propLeaks ?? []) report.findings.push({ ...leak, box: `<${leak.component ?? leak.tag}>`, states: expanded.states.map(st => st.choices) });
  if (expanded.dynamics.length) report.coverage = { ...report.coverage, assumptions: [...(report.coverage?.assumptions ?? []), `${expanded.dynamics.length} dynamic value(s) undeclared: checked only where a higher-ranked declaration beats them`] };
  return report;
}
