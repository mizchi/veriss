// CSS Modules (*.module.css): a module's classes and keyframes are local to it. Its exports are an object from each
// local class name to the class the bundler writes (here cm-<module>-<name>, with the classes it composes). Its rules,
// renamed the same way, are blocks for lowerNested, each with the module file and line its CSS was written at, so the
// selector checks (W_CSS_SELECTOR_*) and the scope checks (E_SCOPE_*: the local classes are the component's) see them
// and report them in the module. A module may also be inline (a Vue SFC's <style module>): its text, the file it is in
// and the line its text starts at are given, and it is reported there.
// node:fs and node:path are read only where they exist (Node), so this module still loads elsewhere.
import postcss from 'postcss';

const builtin = name => globalThis.process?.getBuiltinModule?.(name);
const basename = file => String(file).split(/[\\/]/).pop();

export const isCssModule = specifier => /\.module\.css$/.test(specifier);

// The conditional at-rules lowerNested keeps around a rule (nested.mjs)
const conditional = new Set(['media', 'supports', 'container']);
// :global(…) / :local(…) in the functional form (one level of parentheses inside)
const SCOPED = /:(global|local)\(((?:[^()]|\([^()]*\))*)\)/g;

// The bundler's resolution, or the module next to the importing file on disk
const resolver = (resolveModule, importer) => specifier => {
  if (resolveModule) return resolveModule(specifier, importer);
  const fs = builtin('node:fs'), path = builtin('node:path');
  if (!fs || !path || !/^\.\.?\//.test(specifier) || !importer || !path.isAbsolute(importer)) return null;
  const file = path.resolve(path.dirname(importer), specifier);
  return fs.existsSync(file) ? { file, source: fs.readFileSync(file, 'utf8') } : null;
};

/**
 * The CSS modules a component imports, and those they compose from.
 * @param {{specifier: string, importer: string, inline?: {file?: string, source: string, line: number, base: string}}[]} imports
 *   inline: a module written in the importer itself (its text starts at line; base names its classes, cm-<base>-<class>)
 * @returns {{exports: Map<string, object>, files: Map<string, string|null>, blocks: object[], css: string, classes: string[], escapes: object[], unknowns: object[]}}
 *   files: each import's specifier to its module file (null when it does not resolve)
 */
export function readCssModules(imports, resolveModule) {
  const modules = new Map(), bases = new Set(), unknowns = [], blocks = [], extra = [], escapes = [], files = new Map();
  const unknown = message => { if (!unknowns.some(u => u.message === message)) unknowns.push({ code: 'U_CSS_MODULES', message }); };
  // a part of the module not read: a class it may define is not known to be missing (mod.partial)
  const unread = (mod, message) => { mod.partial = true; unknown(message); };
  // The class (or keyframes name) a local name is renamed to: cm-<module>-<name>, or with the module's number when two
  // modules would give the same one (a.module.css .b-c and a-b.module.css .c)
  const taken = new Map();
  const scoped = (mod, name, kind = 'class') => {
    const key = `${kind}\u0000${mod.key}\u0000${name}`;
    if (mod.scoped.has(key)) return mod.scoped.get(key);
    let out = `cm-${mod.base}-${name}`;
    if (taken.has(`${kind}\u0000${out}`) && taken.get(`${kind}\u0000${out}`) !== key) out = `cm${mod.id}-${mod.base}-${name}`;
    taken.set(`${kind}\u0000${out}`, key);
    mod.scoped.set(key, out);
    return out;
  };

  // (an inline module is keyed by its importer and specifier: one file may hold several)
  const load = (specifier, importer, inline) => {
    const r = inline ? { file: inline.file, source: inline.source, key: `${importer}\u0000${specifier}` } : resolver(resolveModule, importer)(specifier);
    if (!r) { unknown(`${specifier} (imported by ${importer}) is not resolved: its classes are not known`); return null; }
    const key = r.key ?? r.file;
    if (modules.has(key)) return modules.get(key);
    let base = (inline?.base ?? basename(r.file).replace(/\.module\.css$/, '')).replace(/[^\w-]/g, '_') || 'module';
    for (let n = 2; bases.has(base); n++) base = `${base.replace(/-\d+$/, '')}-${n}`;
    bases.add(base);
    const mod = { key, file: r.file, base, id: modules.size + 1, offset: (inline?.line ?? 1) - 1, locals: new Set(), keyframes: new Set(), composes: new Map(), scoped: new Map(), partial: false };
    modules.set(key, mod);
    read(mod, r.source);
    return mod;
  };

  // A selector with its local classes renamed and its :global(…) / :local(…) unwrapped; null when it is not read
  const rename = (mod, selector) => {
    // (a selector reaching past the component: E_SCOPE_ESCAPE, by the selector as written)
    if (/:global\(/.test(selector) && !escapes.some(e => e.selector === selector.trim())) escapes.push({ selector: selector.trim(), kind: ':global' });
    if (/\\/.test(selector)) { unread(mod, `${selector} in ${mod.file}: an escaped class name is not read`); return null; }
    if (/:(?:global|local)(?!\()/.test(selector.replace(SCOPED, ''))) { unread(mod, `${selector} in ${mod.file}: :global / :local without parentheses (switching the mode for the rest of the selector) is not read`); return null; }
    // (an id is scoped and exported by the bundler too, which is not modeled: the rule is not read)
    const outside = selector.replace(SCOPED, (m, kind, inner) => kind === 'global' ? '' : inner).replace(/\[[^\]]*\]/g, '');
    if (/#-?[_a-zA-Z]/.test(outside)) { unread(mod, `${selector} in ${mod.file}: an id selector in a CSS module (scoped by the bundler) is not read`); return null; }
    let out = '', at = 0;
    const local = text => text.split(/(\[[^\]]*\])/).map((part, i) => i % 2 ? part : part.replace(/\.(-?[_a-zA-Z][\w-]*)/g, (m, name) => { mod.locals.add(name); return `.${scoped(mod, name)}`; })).join('');
    for (const m of selector.matchAll(SCOPED)) {
      out += local(selector.slice(at, m.index)) + (m[1] === 'global' ? m[2] : local(m[2]));
      at = m.index + m[0].length;
    }
    return out + local(selector.slice(at));
  };

  const read = (mod, source) => {
    let root;
    try { root = postcss.parse(source, { from: mod.file }); } catch (error) { unread(mod, `${mod.file} does not parse: ${error.reason ?? error.message}`); return; }
    // keyframes first: an animation in any rule may name one
    root.walkAtRules(/keyframes$/i, a => { if (!/^:global\(/.test(a.params)) mod.keyframes.add(a.params.replace(/^:local\((.*)\)$/, '$1').trim()); });
    const localName = name => mod.keyframes.has(name) ? scoped(mod, name, 'keyframes') : name;
    const animations = node => node.walkDecls(/^animation(?:-name)?$/i, d => { d.value = d.value.split(/(\s*,\s*|\s+)/).map(t => localName(t)).join(''); });
    const rule = (r, wrappers) => {
      // a selector list is a rule per selector (a nested rule's & is each of them)
      const selectors = postcss.list.comma(r.selector).map(part => rename(mod, part));
      if (selectors.some(x => x === null)) return;
      // composes: only on a rule of one class (its classes join that class's export); not CSS
      for (const d of r.nodes.filter(n => n.type === 'decl' && n.prop.toLowerCase() === 'composes')) {
        const own = /^\s*\.(-?[_a-zA-Z][\w-]*)\s*$/.exec(r.selector)?.[1];
        const m = /^(.+?)(?:\s+from\s+(?:(global)|(['"])(.+)\3))?\s*$/.exec(d.value);
        if (!own || !m) unknown(`composes: ${d.value} in ${mod.file} at line ${mod.offset + d.source.start.line}: composes is read on a rule of one class`);
        else {
          const list = mod.composes.get(own) ?? [];
          for (const name of m[1].trim().split(/\s+/)) list.push({ name, from: m[2] ? 'global' : m[4] ?? null });
          mod.composes.set(own, list);
        }
        const note = postcss.comment({ text: 'composes' });
        note.raws.before = d.raws.before;
        d.replaceWith(note);
      }
      r.walkRules(n => { const s = rename(mod, n.selector); if (s !== null) n.selector = s; else n.remove(); });
      animations(r);
      // the rule's text after its {, at the line of its {
      const head = (r.raws.selector?.raw ?? r.selector) + (r.raws.between ?? '');
      const whole = r.toString().replace(/^\s*/, '');
      const body = whole.slice(whole.indexOf('{', head.length - 1) + 1, whole.lastIndexOf('}'));
      const line = mod.offset + r.source.start.line + head.split('\n').length - 1;
      const prefix = wrappers.map(w => `@${w.name} ${w.params}{`).join('');
      const text = `${prefix}${body}${'}'.repeat(wrappers.length)}`;
      for (const selector of selectors) blocks.push({ selector, text, head: 1, origin: { file: mod.file, line, name: mod.base, ...(prefix ? { lines: text.split('\n').map((_, i) => line + i) } : {}) } });
    };
    const walk = (nodes, wrappers) => {
      for (const n of nodes) {
        if (n.type === 'rule') rule(n, wrappers);
        else if (n.type === 'atrule' && conditional.has(n.name.toLowerCase())) walk(n.nodes ?? [], [...wrappers, { name: n.name, params: n.params }]);
        else if (n.type === 'atrule' && /keyframes$/i.test(n.name)) { const name = n.params.replace(/^:(?:global|local)\((.*)\)$/, '$1').trim(); const copy = n.clone({ params: /^:global\(/.test(n.params) ? name : localName(name) }); extra.push(copy.toString()); }
        else if (n.type === 'atrule' && n.name.toLowerCase() === 'value') unread(mod, `@value ${n.params} in ${mod.file}: CSS Modules values are not read`);
        else if (n.type === 'atrule' && ['font-face', 'property', 'counter-style'].includes(n.name.toLowerCase())) extra.push(n.toString());
        else if (n.type === 'atrule') unread(mod, `@${n.name} ${n.params} in ${mod.file}: not read in a CSS module`);
      }
    };
    walk(root.nodes, []);
  };

  // a class's export: its own class and the classes it composes (in order), each once
  // (seen: the classes on the path to this one; a class composed through two others is not a cycle)
  const exported = (mod, name, seen = new Set()) => {
    const key = `${mod.key}\u0000${name}`;
    if (seen.has(key)) { unknown(`composes in ${mod.file}: .${name} composes itself`); return []; }
    seen = new Set([...seen, key]);
    const out = [];
    for (const c of mod.composes.get(name) ?? []) {
      if (c.from === 'global') out.push(c.name);
      else if (c.from) { const other = load(c.from, mod.file); if (other && other.locals.has(c.name)) out.push(...exported(other, c.name, seen)); else if (other) unknown(`composes: ${c.name} from '${c.from}' in ${mod.file}: ${other.file} has no class .${c.name}`); }
      else if (mod.locals.has(c.name)) out.push(...exported(mod, c.name, seen));
      else unknown(`composes: ${c.name} in ${mod.file}: the module has no class .${c.name}`);
    }
    return [...new Set([scoped(mod, name), ...out])];
  };

  // (files: the key each import's exports are under; for a file, the file)
  for (const { specifier, importer, inline } of imports) files.set(specifier, load(specifier, importer, inline)?.key ?? null);
  const exports = new Map();
  // (modules loaded while composing are exported too)
  for (let size = -1; size !== modules.size;) {
    size = modules.size;
    for (const mod of [...modules.values()]) if (!exports.has(mod.key)) exports.set(mod.key, Object.fromEntries([...mod.locals].map(name => [name, exported(mod, name).join(' ')])));
  }
  const classes = [...modules.values()].flatMap(mod => [...mod.locals].map(name => scoped(mod, name)));
  // each class as written, by the class it is renamed to (for messages)
  const names = new Map([...modules.values()].flatMap(mod => [...mod.locals].map(name => [scoped(mod, name), name])));
  // the modules a part of which was not read
  const partial = new Set([...modules.values()].filter(mod => mod.partial).map(mod => mod.key));
  return { exports, files, blocks, css: extra.join('\n'), classes, escapes, unknowns, names, partial };
}
