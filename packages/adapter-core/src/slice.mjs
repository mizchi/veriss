// ADR-0032: the part of a module a component's summary is made from. The component's declaration, every top-level
// statement that declares nothing (imports, export lists, expressions), and the declarations these reach by name,
// transitively; the other declarations are blanked: their line breaks are kept and their last line becomes spaces,
// so each kept statement stays at its line and column (not at its offset). An edit inside a blanked declaration that
// keeps its lines and the length of its last line leaves the slice as it was. A name is reached when it is written anywhere in a kept statement, a property or a
// shadowing local too: more is kept than is read, never less. The statements are an ESTree module body (start, end);
// the adapter parses.

const walk = function* (node) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) { for (const n of node) yield* walk(n); return; }
  if (typeof node.type === 'string') yield node;
  for (const [k, v] of Object.entries(node)) if (k !== 'loc' && k !== 'metadata' && k !== 'parent') yield* walk(v);
};
/** The names written in a node (identifiers and JSX identifiers). */
export const writtenNames = node => new Set([...walk(node)].filter(n => n.type === 'Identifier' || n.type === 'JSXIdentifier').map(n => n.name));
const blank = segment => { const last = segment.lastIndexOf('\n'); return '\n'.repeat(segment.split('\n').length - 1) + ' '.repeat(segment.length - last - 1); };
// The names a top-level statement declares (none: it is kept).
const declared = st => {
  const d = st.type === 'ExportNamedDeclaration' ? st.declaration : st;
  if (st.type === 'ExportDefaultDeclaration') return /Declaration$/.test(st.declaration?.type ?? '') ? ['default', ...(st.declaration.id ? [st.declaration.id.name] : [])] : [];
  if (!d) return [];
  if (d.type === 'VariableDeclaration') return d.declarations.flatMap(x => [...writtenNames(x.id)]);
  if (/^(FunctionDeclaration|ClassDeclaration|TSTypeAliasDeclaration|TSInterfaceDeclaration|TSEnumDeclaration)$/.test(d.type) && d.id?.name) return [d.id.name];
  return [];
};

/**
 * The text of the module with what component name does not reach blanked (the text itself when name is declared by no
 * statement).
 * @param {string} text
 * @param {Array<object>} body the module's top-level statements
 * @param {string} name
 * @param {{blankable?: (statement: object) => boolean}} [options] blankable: whether a declaration the component does
 *   not reach may be blanked (the adapter's analysis may read some of the module whatever the component reaches)
 */
export function sliceModule(text, body, name, { blankable = () => true } = {}) {
  const statements = body.map(st => ({ st, names: declared(st) }));
  if (!statements.some(s => s.names.includes(name))) return text;
  const kept = new Set(statements.filter(s => !s.names.length || s.names.includes(name) || !blankable(s.st)));
  const reached = new Set();
  for (let grew = true; grew;) {
    grew = false;
    for (const s of kept) for (const n of writtenNames(s.st)) reached.add(n);
    for (const s of statements) if (!kept.has(s) && s.names.some(n => reached.has(n))) { kept.add(s); grew = true; }
  }
  let out = '', at = 0;
  for (const s of statements) if (!kept.has(s)) { out += text.slice(at, s.st.start) + blank(text.slice(s.st.start, s.st.end)); at = s.st.end; }
  return out + text.slice(at);
}
