// vanilla-extract, statically: the .css.ts modules a component imports are read without running them. style(),
// style([...]) compositions, styleVariants() and globalStyle() over values the module determines (literals, module
// constants, other .css.ts modules' exports) are evaluated in the module's order, and their CSS is made by
// vanilla-extract's own transformCss (the cascade order of its @media blocks included), loaded from the project.
//
// Why not run the module (as vanilla-extract's bundler plugins do): a lint run would then execute the project's code.
// What the static reading does not know (createTheme, createVar, functions) is Unknown: a declaration whose value is
// not known is left out and named; an export that is not known is Unknown where a class reads it.
import { parse } from '@babel/parser';

const UNK = Symbol('unknown');
const unknownValue = why => ({ [UNK]: why });
const isUnknown = v => v !== null && typeof v === 'object' && UNK in v;
const hash = text => { let h = 5381; for (const c of text) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0; return h.toString(36); };
const node = name => globalThis.process?.getBuiltinModule?.(name);

// vanilla-extract's transformCss, from where the project installs it (next to the .css.ts file: a project that uses
// vanilla-extract has it), else from here (this package's own dev install, for its tests).
function loadTransformCss(file) {
  const createRequire = node('node:module')?.createRequire;
  if (!createRequire) return null;
  for (const from of [file, import.meta.url]) {
    try { return createRequire(from)('@vanilla-extract/css/transformCss').transformCss; } catch { /* next */ }
  }
  return null;
}

/** Does this source import @vanilla-extract/css (a .css.ts module)? */
const unwrapTs = n => n && ['TSAsExpression', 'TSSatisfiesExpression'].includes(n.type) ? n.expression : n;
// The AST nodes under a node, recursively (position data skipped).
function* nodesOf(node) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) { for (const n of node) yield* nodesOf(n); return; }
  if (typeof node.type !== 'string') return;
  yield node;
  for (const [k, v] of Object.entries(node)) if (!['loc', 'start', 'end', 'extra', 'leadingComments', 'trailingComments', 'innerComments'].includes(k)) yield* nodesOf(v);
}
// The names a pattern binds.
const patternIds = p => !p ? [] : p.type === 'Identifier' ? [p.name] : p.type === 'AssignmentPattern' ? patternIds(p.left) : p.type === 'RestElement' ? patternIds(p.argument)
  : p.type === 'ObjectPattern' ? p.properties.flatMap(x => patternIds(x.type === 'RestElement' ? x : x.value)) : p.type === 'ArrayPattern' ? p.elements.flatMap(patternIds) : [];

export const isVanillaModule = source => /from\s+['"]@vanilla-extract\/css['"]/.test(source);

/**
 * Read the .css.ts modules reachable from `entry` ({file, source}).
 * @returns {{exports: Map<file, object>, css: string, classes: string[], unknowns: Array<{code, message}>}}
 *   exports: each module's exports (class strings, objects of them, constants; Unknown values as {[UNK]: why})
 */
export function readVanilla(entries, load) {
  const modules = new Map(), order = [], unknowns = [];
  const unknown = message => { if (!unknowns.some(u => u.message === message)) unknowns.push({ code: 'U_VANILLA_EXTRACT', message }); };
  const cssObjs = [], localClassNames = [], composedClassLists = [];

  function read({ file, source }) {
    if (modules.has(file)) return modules.get(file);
    const mod = { file, exports: {}, base: file.replace(/^.*[\\/]/, '').replace(/\.css\.[jt]s$|\.[jt]sx?$/, '') };
    modules.set(file, mod);
    let ast;
    try { ast = parse(source, { sourceType: 'module', plugins: ['typescript'] }); }
    catch (error) { unknown(`${mod.base}: it does not parse (${error.message})`); return mod; }
    const api = new Map(), imported = new Map(), consts = new Map(), values = new Map(), deps = [];
    let counter = 0;
    const exported = [];
    const text = n => source.slice(n.start, n.end);
    for (const stmt of ast.program.body) {
      if (stmt.type !== 'ImportDeclaration' || stmt.importKind === 'type') continue;
      if (stmt.source.value === '@vanilla-extract/css') { for (const s of stmt.specifiers) if (s.type === 'ImportSpecifier') api.set(s.local.name, s.imported.name ?? s.imported.value); continue; }
      deps.push(stmt.source.value);
      for (const s of stmt.specifiers) imported.set(s.local.name, { specifier: stmt.source.value, name: s.type === 'ImportNamespaceSpecifier' ? '*' : s.type === 'ImportDefaultSpecifier' ? 'default' : s.imported.name ?? s.imported.value });
    }
    // The .css.ts modules this one imports are read before its own statements, in import order (a bundler evaluates
    // them first, so their CSS comes first).
    // (side-effect imports too: import './x.css' runs its globalStyle calls)
    for (const specifier of new Set(deps)) { const target = load(specifier, file); if (target && isVanillaModule(target.source)) read(target); }
    // An imported binding: another .css.ts module's export.
    const importedValue = name => {
      const { specifier, name: what } = imported.get(name);
      const target = load(specifier, file);
      if (!target || !isVanillaModule(target.source)) return unknownValue(`${name} comes from ${specifier}, which is not a .css.ts module read here`);
      const m = read(target);
      return what === '*' ? m.exports : Object.hasOwn(m.exports, what) ? m.exports[what] : unknownValue(`${name} is not an export of ${specifier}`);
    };
    for (const name of imported.keys()) values.set(name, () => importedValue(name));
    const lookup = name => {
      if (values.has(name)) { const v = values.get(name); if (typeof v === 'function') { const r = v(); values.set(name, r); return r; } return v; }
      if (consts.has(name)) { values.set(name, unknownValue(`${name} refers to itself`)); const r = ev(consts.get(name)); values.set(name, r); return r; }
      return unknownValue(`${name} is not a module constant`);
    };
    // A value of the module: literals, objects, arrays, templates, constants and members of them.
    function ev(n) {
      while (['TSAsExpression', 'TSSatisfiesExpression', 'TSNonNullExpression', 'ParenthesizedExpression', 'TSTypeAssertion'].includes(n.type)) n = n.expression;
      switch (n.type) {
        case 'StringLiteral': case 'NumericLiteral': case 'BooleanLiteral': return n.value;
        case 'NullLiteral': return null;
        case 'UnaryExpression': { const v = ev(n.argument); return n.operator === '-' && typeof v === 'number' ? -v : unknownValue(text(n)); }
        case 'TemplateLiteral': {
          const parts = n.expressions.map(ev);
          const bad = parts.find(p => isUnknown(p) || !['string', 'number'].includes(typeof p));
          return bad === undefined ? n.quasis.map((q, i) => q.value.cooked + (i < parts.length ? String(parts[i]) : '')).join('') : isUnknown(bad) ? bad : unknownValue(text(n));
        }
        case 'Identifier': return n.name === 'undefined' ? undefined : lookup(n.name);
        case 'MemberExpression': {
          const o = ev(n.object);
          if (isUnknown(o)) return unknownValue(text(n));
          const key = n.computed ? ev(n.property) : n.property.name;
          return o !== null && typeof o === 'object' && ['string', 'number'].includes(typeof key) && Object.hasOwn(o, key) ? o[key] : unknownValue(text(n));
        }
        case 'ObjectExpression': {
          const out = {};
          for (const p of n.properties) {
            if (p.type === 'SpreadElement') { const v = ev(p.argument); if (isUnknown(v) || v === null || typeof v !== 'object') return unknownValue(text(p)); Object.assign(out, v); continue; }
            if (p.type !== 'ObjectProperty') return unknownValue(text(p));
            const key = p.computed ? ev(p.key) : p.key.type === 'Identifier' ? p.key.name : p.key.value;
            if (isUnknown(key) || !['string', 'number'].includes(typeof key)) return unknownValue(`the key ${text(p.key)}`);
            out[key] = ev(p.value);
          }
          return out;
        }
        case 'ArrayExpression': return n.elements.map(e => e ? ev(e) : undefined);
        case 'CallExpression': return call(n);
        default: return unknownValue(text(n));
      }
    }
    const className = name => `${mod.base}_${name}__${hash(`${file}\u0000${counter++}`)}`;
    // vanilla-extract's mergeStyleRules: objects merged deeply in order, arrays replaced.
    const mergeRules = (a, b) => { const out = { ...a }; for (const [k, v] of Object.entries(b)) out[k] = v && typeof v === 'object' && !Array.isArray(v) && out[k] && typeof out[k] === 'object' && !Array.isArray(out[k]) && !isUnknown(v) && !isUnknown(out[k]) ? mergeRules(out[k], v) : v; return out; };
    // A style object's declarations whose value is not known are left out (and named); its keys must be known.
    const known = (rule, where) => {
      const out = {};
      for (const [k, v] of Object.entries(rule)) {
        if (isUnknown(v)) { unknown(`${where}: the value of ${k} (${v[UNK]}) is not known statically; the declaration is left out`); continue; }
        if (v && typeof v === 'object' && !Array.isArray(v)) out[k] = known(v, where);
        else if (Array.isArray(v) && v.some(isUnknown)) unknown(`${where}: a fallback list for ${k} holds a value not known statically; the declaration is left out`);
        else out[k] = v;
      }
      return out;
    };
    const style = (arg, name) => {
      if (isUnknown(arg)) return arg;
      const cls = className(name);
      localClassNames.push(cls);
      const list = Array.isArray(arg) ? arg.flat(Infinity) : [arg];
      if (list.some(isUnknown)) return unknownValue(`${name}: ${list.find(isUnknown)[UNK]}`);
      const classes = list.filter(x => typeof x === 'string').flatMap(x => x.split(/\s+/)).filter(Boolean);
      const rules = list.filter(x => x && typeof x === 'object');
      const result = classes.length ? `${cls} ${[...new Set(classes)].join(' ')}` : cls;
      if (classes.length) composedClassLists.push({ identifier: cls, classList: result });
      if (rules.length) cssObjs.push({ type: 'local', selector: cls, rule: known(rules.reduce(mergeRules), `${mod.base}.${name}`) });
      return result;
    };
    function call(n, name = '') {
      const fn = n.callee.type === 'Identifier' ? api.get(n.callee.name) : null;
      if (fn === 'style') return style(ev(n.arguments[0]), name || `style${counter}`);
      if (fn === 'composeStyles') return style(n.arguments.map(ev), name || `compose${counter}`);
      if (fn === 'styleVariants') {
        if (n.arguments.length > 1) return unknownValue(`${name}: styleVariants with a mapping function`);
        const map = ev(n.arguments[0]);
        if (isUnknown(map) || map === null || typeof map !== 'object') return unknownValue(`${name}: its variants are not known statically`);
        return Object.fromEntries(Object.entries(map).map(([k, v]) => [k, style(v, `${name}_${k}`)]));
      }
      if (fn === 'globalStyle') {
        const selector = ev(n.arguments[0]), rule = ev(n.arguments[1]);
        if (isUnknown(selector) || typeof selector !== 'string' || isUnknown(rule)) { unknown(`${mod.base}: globalStyle(${text(n.arguments[0])}, …) is not known statically; its CSS is not applied`); return undefined; }
        // a global rule on no class of these modules styles the whole page: not this component's, not applied
        if (!localClassNames.some(c => selector.includes(c))) { unknown(`${mod.base}: globalStyle('${selector}') styles the page outside the components; its CSS is not applied here`); return undefined; }
        cssObjs.push({ type: 'global', selector, rule: known(rule, `${mod.base}: globalStyle`) });
        return undefined;
      }
      if (fn) return unknownValue(`${name || text(n.callee)}: ${fn}() of @vanilla-extract/css is not read statically`);
      return unknownValue(text(n));
    }
    // A write to the module's values (an assignment, ++/--, delete, or a call other than @vanilla-extract/css's given one
    // of its object or array constants, as Object.assign(rule, …)) would change what style() receives: not modeled, so
    // the module is not read.
    const objects = new Set(ast.program.body.flatMap(st => { const d = st.type === 'ExportNamedDeclaration' ? st.declaration : st; return d?.type === 'VariableDeclaration' ? d.declarations : []; })
      .filter(d => d.id.type === 'Identifier' && ['ObjectExpression', 'ArrayExpression'].includes(unwrapTs(d.init)?.type)).map(d => d.id.name));
    const rootName = n => { while (n && ['MemberExpression', 'OptionalMemberExpression'].includes(n.type)) n = n.object; return n?.type === 'Identifier' ? n.name : null; };
    const write = [...nodesOf(ast.program)].find(n => ['AssignmentExpression', 'UpdateExpression'].includes(n.type) || (n.type === 'UnaryExpression' && n.operator === 'delete')
      || (n.type === 'CallExpression' && !(n.callee.type === 'Identifier' && api.has(n.callee.name)) && [n.callee, ...n.arguments].some(a => objects.has(rootName(a)) && (a !== n.callee || a.type !== 'Identifier'))));
    if (write) {
      const why = `${mod.base}: ${text(write)} changes a value of the module, which is not modeled; its styles are not read`;
      unknown(why);
      for (const st of ast.program.body) if (st.type === 'ExportNamedDeclaration' && st.declaration?.type === 'VariableDeclaration') for (const d of st.declaration.declarations) for (const nm of patternIds(d.id)) mod.exports[nm] = unknownValue(why);
      order.push(file);
      return mod;
    }
    // The module in its order: the calls with CSS run as the module would run them.
    for (const stmt of ast.program.body) {
      const decl = stmt.type === 'ExportNamedDeclaration' ? stmt.declaration : stmt;
      if (decl?.type === 'VariableDeclaration') {
        for (const d of decl.declarations) {
          if (!d.init) continue;
          const init = ['TSAsExpression', 'TSSatisfiesExpression'].includes(d.init.type) ? d.init.expression : d.init;
          if (d.id.type === 'Identifier') {
            if (init.type === 'CallExpression') { const v = call(init, d.id.name); values.set(d.id.name, v); if (isUnknown(v)) unknown(`${mod.base}.${d.id.name}: ${v[UNK]}`); }
            else consts.set(d.id.name, init);
            if (stmt.type === 'ExportNamedDeclaration') exported.push(d.id.name);
          } else {
            // destructured (const [themeClass, vars] = createTheme(…)): each name Unknown
            const v = init.type === 'CallExpression' ? call(init, text(d.id)) : unknownValue(text(init));
            if (isUnknown(v)) unknown(`${mod.base}: ${text(d.id)} = ${v[UNK]}`);
            const names = d.id.type === 'ArrayPattern' ? d.id.elements.filter(e => e?.type === 'Identifier').map(e => e.name) : d.id.type === 'ObjectPattern' ? d.id.properties.map(p => p.value?.name).filter(Boolean) : [];
            for (const nm of names) { values.set(nm, unknownValue(`${nm} comes from ${text(init.callee ?? init)}(), which is not read statically`)); if (stmt.type === 'ExportNamedDeclaration') mod.exports[nm] = values.get(nm); }
          }
        }
      } else if (stmt.type === 'ExpressionStatement' && stmt.expression.type === 'CallExpression') {
        const v = call(stmt.expression);
        if (isUnknown(v)) unknown(`${mod.base}: ${v[UNK]}; its CSS is not applied`);
      }
    }
    // the exports' values, once the module is read (a module importing this one reads it after)
    for (const k of exported) mod.exports[k] = lookup(k);
    order.push(file);
    return mod;
  }

  for (const entry of entries) read(entry);
  let css = '';
  if (cssObjs.length) {
    const transformCss = loadTransformCss(entries[0]?.file);
    if (!transformCss) unknown('@vanilla-extract/css is not installed where the project or veriss-react can load it: the .css.ts styles are not applied');
    else css = transformCss({ localClassNames, composedClassLists, cssObjs }).join('\n');
  }
  return { exports: new Map(order.map(f => [f, modules.get(f).exports])), css, classes: localClassNames, unknowns, isUnknown, why: v => v[UNK] };
}
