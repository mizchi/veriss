// ADR-0031 stage 5: the components a React (or Solid) component renders, resolved through resolveModule(specifier,
// importer) -> {file, source}: the module's own functions and relative imports (named, default, aliases, re-exports).
// A package import, one that does not resolve and a tag that is not a function component (a styled one, a member
// expression) are not part of the graph: the adapter reads them as before. The plain stylesheets the graph imports
// (import './x.css', not *.module.css) are the page's: a bundle ships them all, in import order.
import { parse } from '@babel/parser';

const walk = function* (node) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) { for (const n of node) yield* walk(n); return; }
  if (typeof node.type !== 'string') return;
  yield node;
  for (const [k, v] of Object.entries(node)) if (!['loc', 'start', 'end', 'extra', 'leadingComments', 'trailingComments', 'innerComments'].includes(k)) yield* walk(v);
};
export const unwrap = node => {
  while (node && ['TSAsExpression', 'TSSatisfiesExpression', 'TSNonNullExpression', 'ParenthesizedExpression'].includes(node.type)) node = node.expression;
  if (node?.type === 'CallExpression' && /^(?:React\.)?(?:forwardRef|memo)$/.test(node.callee.type === 'MemberExpression' ? `${node.callee.object.name}.${node.callee.property.name}` : node.callee.name ?? '')) return unwrap(node.arguments[0]);
  return node;
};
export const isFunction = node => ['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression'].includes(node?.type);
const nameOf = node => node?.type === 'Identifier' ? node.name : node?.type === 'StringLiteral' ? node.value : undefined;
export const plainStylesheet = spec => /\.css$/i.test(spec) && !/\.module\.css$/i.test(spec);

export function reactModules(resolveModule) {
  const sources = new Map();
  const moduleAt = (file, source) => {
    const key = file;
    if (sources.has(key)) return sources.get(key);
    let mod;
    try { mod = { file, source, ast: parse(source, { sourceType: 'module', plugins: ['jsx', 'typescript'] }) }; }
    catch (error) { mod = { file, source, error: { code: 'U_SUMMARY_MODULE', box: 'component', message: `${file}: ${String(error?.message ?? error)}` } }; }
    sources.set(key, mod);
    return mod;
  };
  const resolved = (spec, from) => {
    if (!/^\.{1,2}\//.test(spec) || /\.css$/i.test(spec)) return null;
    const r = resolveModule(spec, from);
    return r && typeof r.source === 'string' && /\.[cm]?[jt]sx?$/i.test(r.file) ? moduleAt(r.file, r.source) : null;
  };
  // The function component a module binds to a local name, or the component an import of it names.
  const local = (mod, name, seen) => {
    for (const st of mod.ast.program.body) {
      const decl = st.type === 'ExportNamedDeclaration' || st.type === 'ExportDefaultDeclaration' ? st.declaration : st;
      if (decl?.type === 'FunctionDeclaration' && decl.id?.name === name) return { file: mod.file, name };
      if (decl?.type === 'VariableDeclaration') for (const d of decl.declarations) if (d.id.name === name && isFunction(unwrap(d.init))) return { file: mod.file, name };
      if (st.type !== 'ImportDeclaration') continue;
      for (const sp of st.specifiers) if (sp.local.name === name) {
        if (sp.type === 'ImportNamespaceSpecifier') return null;
        const from = resolved(st.source.value, mod.file);
        return from && !from.error ? exported(from, sp.type === 'ImportDefaultSpecifier' ? 'default' : nameOf(sp.imported), seen) : null;
      }
    }
    return null;
  };
  const exported = (mod, name, seen = new Set()) => {
    const key = `${mod.file}#${name}`;
    if (seen.has(key)) return null;
    seen.add(key);
    for (const st of mod.ast.program.body) {
      if (name === 'default' && st.type === 'ExportDefaultDeclaration') {
        const d = unwrap(st.declaration);
        if (d?.type === 'Identifier') return local(mod, d.name, seen);
        return isFunction(d) ? { file: mod.file, name: 'default' } : null;
      }
      if (st.type !== 'ExportNamedDeclaration') continue;
      const decl = st.declaration;
      if (decl?.type === 'FunctionDeclaration' && decl.id?.name === name) return { file: mod.file, name };
      if (decl?.type === 'VariableDeclaration') for (const d of decl.declarations) if (d.id.name === name) return isFunction(unwrap(d.init)) ? { file: mod.file, name } : null;
      for (const sp of st.specifiers ?? []) if (nameOf(sp.exported) === name) {
        if (!st.source) return local(mod, sp.local.name, seen);
        const from = resolved(st.source.value, mod.file);
        return from && !from.error ? exported(from, nameOf(sp.local), seen) : null;
      }
    }
    if (name !== 'default') for (const st of mod.ast.program.body) if (st.type === 'ExportAllDeclaration' && !st.exported) {
      const from = resolved(st.source.value, mod.file), found = from && !from.error && exported(from, name, seen);
      if (found) return found;
    }
    return null;
  };
  // The function of a component: the named one, else the default export.
  const functionOf = (mod, name) => {
    for (const st of mod.ast.program.body) {
      if (name === 'default' && st.type === 'ExportDefaultDeclaration') {
        const d = unwrap(st.declaration);
        if (d?.type === 'Identifier') return functionOf(mod, d.name);
        return isFunction(d) ? d : null;
      }
      const decl = st.type === 'ExportNamedDeclaration' || st.type === 'ExportDefaultDeclaration' ? st.declaration : st;
      if (decl?.type === 'FunctionDeclaration' && decl.id?.name === name) return decl;
      if (decl?.type === 'VariableDeclaration') for (const d of decl.declarations) if (d.id.name === name && isFunction(unwrap(d.init))) return unwrap(d.init);
    }
    return null;
  };
  /** What a component renders: each capitalized JSX tag and the component it resolves to (or null). */
  const nodeOf = (file, name, source) => {
    const mod = moduleAt(file, source ?? sources.get(file)?.source);
    if (mod.error) return { tags: new Map(), error: mod.error, source: mod.source };
    const fn = functionOf(mod, name);
    if (!fn) return { tags: new Map(), error: { code: 'U_SUMMARY_MODULE', box: 'component', message: `no function component ${name} in ${file}` }, source: mod.source };
    const tags = new Map();
    for (const n of walk(fn.body)) {
      if (n.type !== 'JSXOpeningElement' || n.name.type !== 'JSXIdentifier' || !/^[A-Z]/.test(n.name.name) || tags.has(n.name.name)) continue;
      tags.set(n.name.name, local(mod, n.name.name, new Set()));
    }
    return { tags, source: mod.source };
  };
  /** The plain stylesheets the module imports and those its imports and re-exports do, in import order: {sheets:
   * [{file, source}], missing, uncertain}. uncertain: the imports of type specifiers only whose module would bring
   * other stylesheets; TypeScript drops such an import, but keeps it under verbatimModuleSyntax. */
  const stylesheets = (file, source) => {
    const collect = (root, into = { sheets: [], missing: [], typeOnly: [], seen: new Set() }) => {
      const visit = mod => {
        if (!mod || mod.error || into.seen.has(mod.file)) return;
        into.seen.add(mod.file);
        for (const st of mod.ast.program.body) {
          const edge = st.type === 'ImportDeclaration' || ((st.type === 'ExportNamedDeclaration' || st.type === 'ExportAllDeclaration') && st.source);
          if (!edge || !/^\.{1,2}\//.test(st.source.value)) continue;
          // (import type and export type are erased)
          if (st.importKind === 'type' || st.exportKind === 'type') continue;
          if (st.specifiers?.length && st.specifiers.every(sp => sp.importKind === 'type' || sp.exportKind === 'type')) { into.typeOnly.push({ spec: st.source.value, mod: resolved(st.source.value, mod.file) }); continue; }
          if (plainStylesheet(st.source.value)) {
            // (a vanilla-extract module, './x.css' resolved to x.css.ts, is read by the adapter, not as a stylesheet)
            const r = resolveModule(st.source.value, mod.file);
            if (!r || typeof r.source !== 'string') into.missing.push(st.source.value);
            else if (/\.css$/i.test(r.file) && !into.sheets.some(s => s.file === r.file)) into.sheets.push({ file: r.file, source: r.source });
          } else visit(resolved(st.source.value, mod.file));
        }
      };
      visit(root);
      return into;
    };
    const { sheets, missing, typeOnly } = collect(moduleAt(file, source));
    // (a module the rest of the graph imports anyway brings its stylesheets whether the type import is kept or not)
    const has = new Set(sheets.map(s => s.file));
    const uncertain = [...new Set(typeOnly.filter(u => { const c = u.mod && collect(u.mod); return c && (c.missing.length || c.sheets.some(s => !has.has(s.file))); }).map(u => u.spec))];
    return { sheets, missing, uncertain };
  };
  return { nodeOf, stylesheets, sourceOf: file => sources.get(file)?.source };
}
