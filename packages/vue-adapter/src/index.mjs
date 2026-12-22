// Vue 3 SFC adapter for veriss. The template's branches are choices: v-if / v-else-if / v-else chains,
// v-show (display: none when false), :class objects, arrays and literal conditionals, literal-conditional bindings
// of other attributes, and v-for item counts. Every combination is analysed by the core (adapter-core), the same way
// as the Svelte adapter. A condition is named by its expression source; !x negates x.
//
// Unknown (never verified): child components, <slot>, v-html, <component :is>, a dynamic :class or :style that is
// not a literal shape, a <style module> that is scoped, in a preprocessor's language or read through useCssModule(), and
// more states than maxStates. Scoped styles are unscoped (:deep(x) and
// :slotted(x) become x, and a selector holding :global(x) becomes x, as Vue compiles it): analysed alone, a component's scoped selectors match its own elements.
import { parse, compileStyle } from 'vue/compiler-sfc';
import { parseExpression, parse as parseScript } from '@babel/parser';
import { summarizeGraph, declaresNoshift, retiredOn, product, merge, choose, conditionKey, analyzeStates, scopeEscapes, boundary, literalUnionProps, propsMembers, literalChoicesAgree, authoredItems, listItems, itemsMisplaced, readCssModules, lowerNested, relocateSelectorWarnings, relocateFindings } from 'veriss-adapter-core';

const ELEMENT = 1, TEXT = 2, COMMENT = 3, INTERPOLATION = 5, ATTRIBUTE = 6, DIRECTIVE = 7;
// An element or a child's tag that declares noshift in data-veriss: written, or bound to a literal (or a conditional of
// two), which the renderer writes as the attribute. Any other binding is not read.
const ownsNoshift = node => node.props.some(p => {
  if (p.type === ATTRIBUTE) return p.name === 'data-veriss' && declaresNoshift(p.value?.content);
  if (p.type !== DIRECTIVE || p.name !== 'bind' || p.arg?.content !== 'data-veriss' || !p.exp) return false;
  let e; try { e = parseExpression(p.exp.content); } catch { return false; }
  return (e.type === 'ConditionalExpression' ? [e.consequent, e.alternate] : [e]).some(x => x.type === 'StringLiteral' && declaresNoshift(x.value));
});
const COMPONENT = 1, SLOT = 2, TEMPLATE = 3;
const escapeText = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeAttr = s => escapeText(s).replace(/"/g, '&quot;');
const voidTags = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);

// Vue's compiler replaces a whole selector that holds :global(x) at its top level by x (`.a :global(.b) .c` is `.b`);
// inside a pseudo-class's list (`:is(:global(.a), .b)`) it is unwrapped in place, as below. Each such selector of a
// rule's prelude is cut to its :global argument; comments are not selectors, and line breaks are kept (findings keep
// their lines).
const globalOnly = prelude => {
  // The prelude with comments blanked (same length): commas, parentheses and :global are found in it.
  const bare = prelude.replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' '));
  const parts = [];
  let depth = 0, from = 0;
  for (let i = 0; i <= bare.length; i++) {
    const c = bare[i];
    if (c === '(') depth++; else if (c === ')') depth = Math.max(0, depth - 1);
    else if (i === bare.length || (c === ',' && depth === 0)) { parts.push([from, i]); from = i + 1; }
  }
  return parts.map(([a, b]) => {
    const part = prelude.slice(a, b), text = bare.slice(a, b);
    let at = -1;
    for (let i = 0, d = 0; i < text.length && at < 0; i++) { if (text[i] === '(') d++; else if (text[i] === ')') d--; else if (d === 0 && text.startsWith(':global(', i)) at = i; }
    if (at < 0) return part;
    let end = at + 8;
    for (let d = 1; end < text.length && d > 0; end++) { if (text[end] === '(') d++; else if (text[end] === ')') d--; }
    const inner = part.slice(at + 8, end - 1), lead = /^\s*/.exec(part)[0], trail = /\s*$/.exec(part)[0];
    const lines = s => (s.match(/\n/g) ?? []).length;
    return `${lead}${inner}${'\n'.repeat(Math.max(0, lines(part) - lines(lead) - lines(trail) - lines(inner)))}${trail}`;
  }).join(',');
};
export const unscopeVueCSS = css => css.replace(/(^|[{};])([^{};]*:global\([^{};]*)(?=\{)/g, (m, before, prelude) => before + globalOnly(prelude))
  .replace(/\/\*[\s\S]*?\*\/|:(?:deep|slotted|global)\(([^()]*)\)/g, (m, inner) => inner ?? m);

// Composition (ADR 0022): a child component imported from a .vue file by a relative path is expanded in its place,
// its elements and its scoped CSS scoped as Vue's compiler scopes them (data-v-<id> on every element, and on the
// child's root the parent's id too), so a parent's scoped rule reaches the child's root through the class on its tag
// and no further. node:fs and node:path are read only where they exist (Node), so the adapter still loads elsewhere.
const node = name => globalThis.process?.getBuiltinModule?.(name);
const MAX_DEPTH = 4;
// Every file the adapter reads besides the one checked goes through readFile (a file's text, or null where there is
// none): an incremental store (ADR-0032) gives its own, which records what each result read.
const fsRead = f => { const fs = node('node:fs'); if (!fs || !f) return null; try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };
const scopeIdOf = file => { let h = 2166136261; for (const c of file) h = Math.imul(h ^ c.codePointAt(0), 16777619); return (h >>> 0).toString(16).padStart(8, '0'); };
const tagKey = name => name.replace(/-/g, '').toLowerCase();
// The relative .vue imports of <script setup>, by the tag that names them (PascalCase or kebab-case).
function vueImports(script, file) {
  const path = node('node:path'), fs = node('node:fs');
  if (!script || !file || !path || !fs) return new Map();
  let body;
  try { body = parseScript(script.content, { sourceType: 'module', plugins: ['typescript'] }).program.body; } catch { return new Map(); }
  const out = new Map();
  for (const d of body) {
    if (d.type !== 'ImportDeclaration' || !/^\.\.?\/.*\.vue$/.test(d.source.value)) continue;
    const local = d.specifiers.find(x => x.type === 'ImportDefaultSpecifier')?.local.name;
    if (local) out.set(tagKey(local), path.resolve(path.dirname(file), d.source.value));
  }
  return out;
}
// A component's CSS: unscoped when it is checked alone, scoped as Vue compiles it (lines kept) when composed. A scoped
// sheet the compiler rejects (an unclosed block) gives no code: its errors are returned, and the sheet is read unscoped.
function componentCSS(sheets, id) {
  const errors = [];
  const css = sheets.map(s => {
    if (!id) return unscopeVueCSS(s.content);
    if (!s.scoped) return s.content;
    const out = compileStyle({ source: s.content, filename: 'component.vue', id: `data-v-${id}`, scoped: true, trim: false });
    if (out.errors.length) { errors.push(...out.errors.map(e => String(e.message ?? e))); return unscopeVueCSS(s.content); }
    return out.code;
  }).join('\n');
  return { css, errors };
}
// What a component takes from the attributes on its tag (Vue's fallthrough): its declared props (a Set of keys as tagKey
// gives them; null when they are not read) and inheritAttrs (true, false, or null when it is not a literal).
function attrFacts(descriptor) {
  let props = new Set(), inherit = true;
  const keyOf = p => p.key?.type === 'Identifier' ? p.key.name : p.key?.value;
  const read = (content, setup) => {
    let body;
    try { body = parseScript(content, { sourceType: 'module', plugins: ['typescript'] }).program.body; } catch { props = null; inherit = null; return; }
    const options = obj => {
      for (const p of obj.properties) {
        if (p.type !== 'ObjectProperty') { inherit = null; props = null; continue; }
        if (keyOf(p) === 'inheritAttrs') inherit = p.value.type === 'BooleanLiteral' ? p.value.value : null;
        if (keyOf(p) === 'props') declared(p.value);
      }
    };
    const declared = v => {
      if (!v || props === null) return;
      if (v.type === 'ArrayExpression') for (const e of v.elements) e?.type === 'StringLiteral' ? props.add(tagKey(e.value)) : (props = null);
      else if (v.type === 'ObjectExpression') for (const p of v.properties) p.type === 'ObjectProperty' && keyOf(p) !== undefined ? props.add(tagKey(keyOf(p))) : (props = null);
      else props = null;
    };
    const walk = n => {
      if (!n || typeof n !== 'object' || props === null && inherit === null) return;
      if (setup && n.type === 'CallExpression' && n.callee.name === 'defineProps') {
        if (n.typeParameters) { const members = propsMembers(n.typeParameters.params[0], body); if (members) for (const m of members) m.key ? props?.add(tagKey(m.key.name ?? m.key.value)) : (props = null); else props = null; }
        else declared(n.arguments[0]);
      }
      // defineModel() declares the prop modelValue (defineModel('name'): name); a name that is not a literal is not read.
      if (setup && n.type === 'CallExpression' && n.callee.name === 'defineModel' && props) { const first = n.arguments[0]; first?.type === 'StringLiteral' ? props.add(tagKey(first.value)) : !first || first.type === 'ObjectExpression' ? props.add(tagKey('modelValue')) : (props = null); }
      if (setup && n.type === 'CallExpression' && n.callee.name === 'defineOptions') n.arguments[0]?.type === 'ObjectExpression' ? options(n.arguments[0]) : (inherit = null);
      if (!setup && n.type === 'ExportDefaultDeclaration') {
        const d = n.declaration.type === 'CallExpression' && n.declaration.arguments[0]?.type === 'ObjectExpression' ? n.declaration.arguments[0] : n.declaration;
        d.type === 'ObjectExpression' ? options(d) : (inherit = null, props = null);
      }
      for (const v of Object.values(n)) if (v && typeof v === 'object') Array.isArray(v) ? v.forEach(walk) : walk(v);
    };
    body.forEach(walk);
  };
  if (descriptor.script) read(descriptor.script.content, false);
  if (descriptor.scriptSetup) read(descriptor.scriptSetup.content, true);
  return { props, inherit };
}

// useCssModule() in <script setup>: each top-level `const x = useCssModule()` (or useCssModule('name')) binds x in the
// template to that module. Any other use (a let, a call inside a function, a name that is not a literal, setup() in a
// plain <script>) is not followed: Unknown. Returns the aliases (x to the module's name) and whether every use was read.
function cssModuleHooks(descriptor) {
  const aliases = new Map(), mentions = /\buseCssModule\b/;
  if (descriptor.script && mentions.test(descriptor.script.content)) return { aliases, read: false };
  if (!descriptor.scriptSetup || !mentions.test(descriptor.scriptSetup.content)) return { aliases, read: true };
  let body;
  try { body = parseScript(descriptor.scriptSetup.content, { sourceType: 'module', plugins: ['typescript'] }).program.body; } catch { return { aliases, read: false }; }
  // the local names useCssModule is imported as from vue
  const hooks = new Set(body.filter(d => d.type === 'ImportDeclaration' && d.source.value === 'vue').flatMap(d => d.specifiers.filter(x => x.type === 'ImportSpecifier' && (x.imported.name ?? x.imported.value) === 'useCssModule').map(x => x.local.name)));
  let calls = 0;
  const count = n => { if (!n || typeof n !== 'object') return; if (n.type === 'CallExpression' && n.callee.type === 'Identifier' && hooks.has(n.callee.name)) calls++; for (const v of Object.values(n)) if (v && typeof v === 'object') Array.isArray(v) ? v.forEach(count) : count(v); };
  body.forEach(count);
  for (const d of body) {
    if (d.type !== 'VariableDeclaration' || d.kind !== 'const') continue;
    for (const v of d.declarations) {
      const call = v.init;
      if (v.id.type !== 'Identifier' || call?.type !== 'CallExpression' || call.callee.type !== 'Identifier' || !hooks.has(call.callee.name)) continue;
      const [arg, ...rest] = call.arguments;
      if (rest.length || (arg && arg.type !== 'StringLiteral')) continue;
      aliases.set(v.id.name, arg ? arg.value : '$style');
    }
  }
  // (a use not read: the name is used another way, or imported from elsewhere)
  return { aliases, read: hooks.size > 0 && calls === aliases.size };
}

// The <style module> blocks of an SFC, read as CSS modules: the name each is bound to in the template ($style, or the
// name given, and the consts useCssModule() binds) to the key of its exports (null when it is not read), and
// readCssModules's result. Not read (Unknown): a module that is also scoped (both renamings apply), one in a
// preprocessor's language, two under one name, and a useCssModule() that cssModuleHooks does not follow.
function readModules(descriptor, file, composed, unknown, readFile = fsRead) {
  const bindings = new Map(), imports = [];
  const styles = descriptor.styles.filter(s => s.module);
  const hooks = cssModuleHooks(descriptor);
  if (!hooks.read) unknown('U_VUE_CSS_MODULE', 'useCssModule() is used other than as a top-level const in <script setup> with a literal name: the classes it gives are not read');
  if (!styles.length) { for (const [alias, name] of hooks.aliases) unknown('U_VUE_CSS_MODULE', `useCssModule(${name === '$style' ? '' : `'${name}'`}) (${alias}): the SFC has no <style module${name === '$style' ? '' : `="${name}"`}>`); return { bindings, cm: null }; }
  const component = (file ? String(file).split(/[\\/]/).pop().replace(/\.vue$/, '') : 'component') + (composed && file ? `-${scopeIdOf(file).slice(0, 6)}` : '');
  for (const s of styles) {
    const name = s.module === true ? '$style' : String(s.module);
    if (bindings.has(name)) { unknown('U_VUE_CSS_MODULE', `two <style module> blocks are bound to ${name}: its classes are not read`); bindings.set(name, null); continue; }
    if (s.scoped) { unknown('U_VUE_CSS_MODULE', `<style module scoped> (${name}): both renamings apply, which is not modeled; its classes are not read`); bindings.set(name, null); continue; }
    if (s.lang && !['css', 'postcss'].includes(s.lang)) { unknown('U_VUE_CSS_MODULE', `<style module lang="${s.lang}"> (${name}) is not compiled: its classes are not read`); bindings.set(name, null); continue; }
    bindings.set(name, undefined);
    imports.push({ specifier: name, importer: file, inline: { file, source: s.content, line: s.loc.start.line, base: name === '$style' ? component : `${component}-${name}` } });
  }
  // (A module composed from another file is read through readFile, as every file: a store sees it change.)
  const resolve = (specifier, importer) => {
    const path = node('node:path');
    if (!path || !/^\.\.?\//.test(specifier) || !importer || !path.isAbsolute(importer)) return null;
    const at = path.resolve(path.dirname(importer), specifier), text = readFile(at);
    return typeof text === 'string' ? { file: at, source: text } : null;
  };
  const cm = imports.length ? readCssModules(imports, resolve) : null;
  for (const u of cm?.unknowns ?? []) unknown(u.code, u.message);
  for (const { specifier } of imports) bindings.set(specifier, cm.files.get(specifier));
  for (const [alias, name] of hooks.aliases) {
    if (bindings.has(name)) bindings.set(alias, bindings.get(name));
    else { unknown('U_VUE_CSS_MODULE', `useCssModule(${name === '$style' ? '' : `'${name}'`}) (${alias}): the SFC has no <style module${name === '$style' ? '' : `="${name}"`}>`); bindings.set(alias, null); }
  }
  return { bindings, cm };
}

export function expandVue(source, { maxStates = 64, eachCounts = [0, 1, 2], sourceLines = false, file, compose, composeChildren = false, summaries = [], plainInPage = false, scopeAlone = false, readFile = fsRead } = {}) {
  const { descriptor, errors } = parse(source);
  // plainInPage: the plain <style> blocks are already in the page CSS, at the place the browser loads them (a node of
  // the graph, analysed for its summary): they are not the component's CSS too.
  const sheets = descriptor.styles.filter(s => !s.module && (s.scoped || !plainInPage));
  // compose: {stack (the files above), at (the top component's line of the tag), root: {classes, scope}} when this
  // component is expanded inside another.
  // Opt-in (composeChildren): a composed page multiplies the states, and each takes as long as the larger page does.
  // composeChildren: true expands every child it can read; a Set expands the tags it holds (tagKey) only.
  // summaries: the tags checked by their child's summary (ADR-0031), where nothing on the tag falls through to its root.
  const summarizedTags = new Set(summaries.map(tagKey));
  const imports = composeChildren || summarizedTags.size ? vueImports(descriptor.scriptSetup, file) : new Map(), stack = [...(compose?.stack ?? []), file].filter(Boolean);
  const pathMod = node('node:path');
  const expands = tag => composeChildren === true || (composeChildren instanceof Set && composeChildren.has(tagKey(tag)));
  const resolvable = tag => { const target = expands(tag) && imports.get(tagKey(tag)); return target && !stack.includes(target) && stack.length <= MAX_DEPTH && readFile(target) !== null ? target : null; };
  const findComponents = n => (n.children ?? []).flatMap(c => c.type === ELEMENT ? [...(c.tagType === COMPONENT ? [c] : []), ...findComponents(c)] : []);
  // ADR-0031 stage 5: a tag checked by its child's summary. Not where something on it reaches the child's root (Vue's
  // fallthrough: a class, a style, an attribute that is not a prop, v-show, a spread, a directive; data-veriss), where
  // the child's props are not read, a slot is named by an expression, or slot content is chosen by v-if / v-for:
  // such a tag is expanded where it can be (composeChildren), else Unknown. Returns the slots passed: [name, nodes] ('children' for the default one).
  const childFacts = new Map();
  const factsOf = tag => {
    const target = imports.get(tagKey(tag));
    if (!childFacts.has(target)) { let facts = null; try { const text = readFile(target); if (text !== null) facts = attrFacts(parse(text).descriptor); } catch { /* not parsed */ } childFacts.set(target, facts); }
    return childFacts.get(target);
  };
  const summaryUse = n => {
    if (!summarizedTags.has(tagKey(n.tag)) || !imports.get(tagKey(n.tag))) return null;
    const facts = factsOf(n.tag);
    if (!facts || facts.inherit === null) return null;
    const passes = name => facts.inherit === false || (facts.props !== null && facts.props.has(tagKey(name)));
    for (const p of n.props) {
      if (p.type === ATTRIBUTE) { if (['key', 'ref'].includes(p.name) || (!['class', 'style', 'data-veriss'].includes(p.name) && passes(p.name))) continue; return null; }
      if (['on', 'slot', 'if', 'else-if', 'else', 'for', 'once', 'memo'].includes(p.name)) continue;
      if (p.name === 'model' && (!p.arg || p.arg.isStatic) && passes(p.arg?.content ?? 'modelValue')) continue;
      if (p.name === 'bind' && p.arg?.isStatic && (['key', 'ref'].includes(p.arg.content) || (!['class', 'style', 'data-veriss'].includes(p.arg.content) && passes(p.arg.content)))) continue;
      return null;
    }
    const content = (n.children ?? []).filter(c => !(c.type === TEXT && !c.content.trim()) && c.type !== COMMENT);
    const named = content.filter(c => c.type === ELEMENT && c.tagType === TEMPLATE && c.props.some(p => p.type === DIRECTIVE && p.name === 'slot'));
    const slotOf = c => c.props.find(p => p.type === DIRECTIVE && p.name === 'slot');
    const slotName = d => d.arg?.content && d.arg.content !== 'default' ? d.arg.content : 'children';
    // v-slot on the tag itself names the slot all of its content goes to.
    const onTag = slotOf(n);
    if (onTag) return named.length || (onTag.arg && !onTag.arg.isStatic) ? null : [[slotName(onTag), content]];
    if (named.some(c => slotOf(c).arg && !slotOf(c).arg.isStatic)) return null;
    // A slot template under v-if / v-for is a choice of slot content, which the blocks below do not keep (each state
    // would hold every branch, and one name would stand for all of them): Unknown.
    if (named.some(c => c.props.some(p => p.type === DIRECTIVE && p.name !== 'slot'))) return null;
    const blocks = named.map(c => [slotName(slotOf(c)), c.children]);
    if (new Set(blocks.map(([name]) => name)).size < blocks.length) return null;
    const rest = content.filter(c => !named.includes(c));
    if (rest.length) { if (blocks.some(([name]) => name === 'children')) return null; blocks.push(['children', rest]); }
    return blocks;
  };
  // composed: this component is inside another or holds one that is expanded; its scoped CSS is scoped as Vue compiles it
  // (data-v-<id> on its elements). scopeAlone (analyzeVue's): alone too, when it has a scoped sheet, since the attribute
  // is part of the rule's specificity (.box is .box[data-v-…], 0,2,0), which decides it against the page's rules and the
  // plain sheets. (Without it, alone, the markup and CSS are unscoped, as expandVue has always given them.)
  const composed = Boolean(compose || (descriptor.template && findComponents(descriptor.template.ast).some(c => resolvable(c.tag) && !summaryUse(c))));
  const scopeId = composed || (scopeAlone && sheets.some(s => s.scoped)) ? scopeIdOf(file ?? 'component') : null;
  let passedIds = 0;
  const childCSS = [], childKeys = new Map(), instances = new Map(), childNames = new Map();
  const here = line => compose ? ` data-veriss-src-line="${compose.at}" data-veriss-src-in="${escapeAttr(`${pathMod.basename(file)}:${line}`)}"` : sourceLines ? ` data-veriss-src-line="${line}"` : '';
  const unknowns = [], assumptions = new Set(), templateErrors = [], forItems = new Map();
  const unknown = (code, message) => { if (!unknowns.some(u => u.message === message)) unknowns.push({ code, message }); };
  // The SFC parser's errors (a missing end tag) mean it does not build: compile errors (E_ADAPTER_COMPILE in lint). The
  // parser recovers, and the template it recovered is still analysed.
  const compileErrors = errors.map(e => ({ message: e.message ?? String(e), line: e.loc?.start.line, column: e.loc?.start.column }));
  // <style module> (CSS Modules, as Vite compiles them): its classes are local, renamed cm-<component>-<class> (the module
  // name after the component's for <style module="name">), and the template reads them as $style.x (name.x). Its rules
  // are the component's, reported at their lines in the SFC.
  const cssModules = readModules(descriptor, file, Boolean(compose || composeChildren), unknown, readFile);
  const cm = cssModules.cm, cmReported = new Set();
  // A preprocessor's <style lang="scss|sass|less|stylus"> is read as it is written, as CSS, never compiled: what only the
  // preprocessor understands ($variables, mixins, @use) is not checked.
  for (const style of descriptor.styles) if (style.lang && !['css', 'postcss'].includes(style.lang)) unknown('U_VUE_STYLE_LANG', `<style lang="${style.lang}"> is read as plain CSS, not compiled: its ${style.lang} syntax ($variables, mixins, @use, nesting rules of its own) is not checked`);
  const { css, errors: styleErrors } = componentCSS(sheets, scopeId);
  if (styleErrors.length) unknown('U_VUE_STYLE', `a scoped <style> does not compile (${styleErrors[0]}): it is read unscoped`);
  // On the root (a single root element; Vue passes nothing to a fragment), what the tag above passes down: its classes
  // and attributes where this component inherits them and does not take them as props, and the scope ids above.
  const facts = compose?.root ? attrFacts(descriptor) : null;
  const passed = (() => {
    const r = compose?.root;
    if (!r) return null;
    const name = `<${compose.tag}>`;
    const given = [...r.classes.length ? ['class'] : [], ...r.attrs.map(([n]) => n), ...r.bound];
    if (facts.inherit === null && given.length) unknown('U_VUE_FALLTHROUGH', `${name}: whether it inherits the attributes on its tag (${given.join(', ')}) is not read (inheritAttrs is not a literal)`);
    const inherits = facts.inherit === true;
    const isProp = n => facts.props?.has(tagKey(n.replace(/^:/, '')));
    if (inherits && facts.props === null && (r.classes.length || r.attrs.length || r.bound.length)) unknown('U_VUE_FALLTHROUGH', `${name}: its props are not read, so which attributes on its tag fall through to its root is not known`);
    const attrs = inherits && facts.props !== null ? r.attrs.filter(([n]) => !isProp(n)) : [];
    const bound = inherits && facts.props !== null ? r.bound.filter(n => !isProp(n)) : [];
    if (bound.length) unknown('U_VUE_FALLTHROUGH', `${name}: the bound attributes on its tag (${bound.map(n => `:${n}`).join(', ')}) fall through to its root, which is not modeled`);
    for (const d of r.directives) unknown('U_VUE_FALLTHROUGH', `${name}: v-${d} on its tag applies to its root, which is not modeled`);
    // (props not read: whether class is one of them is not known, so it is not passed)
    return { classes: inherits && facts.props !== null && !isProp('class') ? r.classes : [], attrs, scopes: r.scopes };
  })();
  // Props typed as literal unions (defineProps<{ status: 'Active' | 'Pending' }>()): their text is each value.
  // Props with a literal default (withDefaults(defineProps<…>(), { label: 'Save' }), or defineProps({ label: { default:
  // 'Save' } })): the default (the prop left out) is a state of its own, beside placeholder text for any other value.
  let literalProps = new Map();
  const defaultProps = new Map();
  if (descriptor.scriptSetup) {
    try {
      const body = parseScript(descriptor.scriptSetup.content, { sourceType: 'module', plugins: ['typescript'] }).program.body;
      let call = null, defaults = null;
      const find = node => { if (!node || typeof node !== 'object') return; if (node.type === 'CallExpression' && node.callee.name === 'withDefaults' && node.arguments[1]?.type === 'ObjectExpression') defaults = node.arguments[1]; if (node.type === 'CallExpression' && node.callee.name === 'defineProps' && !call) call = node; for (const v of Object.values(node)) if (v && typeof v === 'object') Array.isArray(v) ? v.forEach(find) : find(v); };
      body.forEach(find);
      if (call?.typeParameters) literalProps = literalUnionProps(propsMembers(call.typeParameters.params[0], body));
      const literal = v => v && ['StringLiteral', 'NumericLiteral'].includes(v.type) ? v.value : undefined;
      const keyOf = p => p.key?.type === 'Identifier' ? p.key.name : p.key?.value;
      for (const p of defaults?.properties ?? []) if (p.type === 'ObjectProperty' && literal(p.value) !== undefined) defaultProps.set(keyOf(p), literal(p.value));
      if (call?.arguments[0]?.type === 'ObjectExpression') for (const p of call.arguments[0].properties) {
        const d = p.type === 'ObjectProperty' && p.value.type === 'ObjectExpression' ? p.value.properties.find(q => q.type === 'ObjectProperty' && keyOf(q) === 'default') : null;
        if (d && literal(d.value) !== undefined) defaultProps.set(keyOf(p), literal(d.value));
      }
      for (const k of literalProps.keys()) defaultProps.delete(k);
    } catch (error) {
      // Not parsed: the props stay placeholder text. A syntax error (a Babel error in the plain script, parsed again
      // without the TypeScript plugin when the block is not lang="ts") does not build: a compile error at its place.
      const lang = descriptor.scriptSetup.lang, start = descriptor.scriptSetup.loc.start;
      const syntax = e => e?.code === 'BABEL_PARSER_SYNTAX_ERROR' && e.loc;
      let failure = syntax(error) ? error : null;
      if (failure && lang !== 'ts') try { parseScript(descriptor.scriptSetup.content, { sourceType: 'module' }); failure = null; } catch (e) { failure = syntax(e) ? e : null; }
      if (failure && (lang === undefined || lang === 'js' || lang === 'ts')) compileErrors.push({ code: failure.reasonCode, message: failure.message.replace(/ \(\d+:\d+\)$/, ''), line: start.line + failure.loc.line - 1, column: failure.loc.line === 1 ? start.column + failure.loc.column : failure.loc.column + 1 });
    }
    if (literalProps.size) assumptions.add(`text of props typed as literal unions (${[...literalProps.keys()].join(', ')}) is each of their values`);
    if (defaultProps.size) assumptions.add(`props with a literal default (${[...defaultProps.keys()].join(', ')}) are checked with that default and with placeholder text for any other value`);
  }
  const limit = { maxStates, onLimit: max => unknown('U_VUE_STATES', `more than ${max} template states; raise maxStates or split the component`) };
  const empty = [{ html: '', choices: {} }];
  const exprChoice = (text, value) => { const { key, negate } = conditionKey(text); return choose(key, value !== negate); };

  // A CSS module's class read in the template ($style.card, $style['title-big']): the classes it gives (none, with an
  // error, when the module does not define it; none, with an Unknown, when that is not known); null when the expression
  // does not read a module.
  function moduleClasses(n, expr, line) {
    if (!['MemberExpression', 'OptionalMemberExpression'].includes(n.type) || n.object.type !== 'Identifier' || !cssModules.bindings.has(n.object.name)) return null;
    const at = cssModules.bindings.get(n.object.name), said = expr.slice(n.start, n.end);
    if (at === null) return [];
    const key = !n.computed ? n.property.name : n.property.type === 'StringLiteral' ? n.property.value : null;
    if (key === null) { unknown('U_CSS_MODULES', `${said} is not a CSS module class known statically`); return []; }
    const ex = cm.exports.get(at);
    if (Object.hasOwn(ex, key)) return ex[key].split(/\s+/).filter(Boolean);
    const dashed = key.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`);
    if (dashed !== key && Object.hasOwn(ex, dashed)) unknown('U_CSS_MODULES', `${said}: the module has .${dashed}; whether ${key} names it depends on the bundler's localsConvention (camelCase)`);
    else if (cm.partial.has(at)) unknown('U_CSS_MODULES', `${said}: the CSS module has no class .${key} in the parts that were read`);
    else {
      const message = `${said}: the CSS module has no class .${key}, so the element gets no class from it`;
      if (!cmReported.has(message)) { cmReported.add(message); templateErrors.push({ code: 'E_CSS_MODULE_CLASS', message, ...(line ? { line: line + n.loc.start.line - 1 } : {}) }); }
    }
    return [];
  }

  // :class (and static class) to class-list variants. (line: the line the expression starts at)
  function classVariants(expr, line) {
    let node;
    try { node = parseExpression(expr); } catch { unknown('U_VUE_DYNAMIC_CLASS', `:class="${expr}" does not parse`); return null; }
    const of = n => {
      if (n.type === 'StringLiteral') return [{ classes: n.value.split(/\s+/).filter(Boolean), choices: {} }];
      const fromModule = moduleClasses(n, expr, line);
      if (fromModule) return [{ classes: fromModule, choices: {} }];
      if (n.type === 'ObjectExpression') {
        let acc = [{ classes: [], choices: {} }];
        for (const p of n.properties) {
          if (p.type !== 'ObjectProperty') return null;
          // a computed key is a CSS module's class ({ [$style.dark]: dark }), or not read
          const fromModule = p.computed ? moduleClasses(p.key, expr, line) : null;
          if (p.computed && !fromModule) return null;
          const name = fromModule ? fromModule.join(' ') : p.key.type === 'Identifier' ? p.key.name : p.key.type === 'StringLiteral' ? p.key.value : null;
          if (name === null) return null;
          const cond = expr.slice(p.value.start, p.value.end);
          const next = [];
          for (const left of acc) for (const on of [true, false]) { const choices = merge(left.choices, exprChoice(cond, on)); if (choices) next.push({ classes: on ? [...left.classes, ...name.split(/\s+/).filter(Boolean)] : left.classes, choices }); }
          acc = next;
        }
        return acc;
      }
      if (n.type === 'ArrayExpression') {
        let acc = [{ classes: [], choices: {} }];
        for (const el of n.elements) {
          const part = el && of(el);
          if (!part) return null;
          const next = [];
          for (const left of acc) for (const right of part) { const choices = merge(left.choices, right.choices); if (choices) next.push({ classes: [...left.classes, ...right.classes], choices }); }
          acc = next;
        }
        return acc;
      }
      if (n.type === 'ConditionalExpression') {
        const yes = of(n.consequent), no = of(n.alternate), cond = expr.slice(n.test.start, n.test.end);
        if (!yes || !no) return null;
        return [...yes.map(v => ({ ...v, choices: merge(v.choices, exprChoice(cond, true)) })), ...no.map(v => ({ ...v, choices: merge(v.choices, exprChoice(cond, false)) }))].filter(v => v.choices);
      }
      return null;
    };
    const out = of(node);
    if (!out) unknown('U_VUE_DYNAMIC_CLASS', `:class="${expr}" is not a literal string, object, array or conditional`);
    return out;
  }

  function element(node, isRoot = false) {
    // items: <min>..<max> in its data-veriss attribute bounds the v-for element that is its whole content.
    const items = authoredItems(node.props.find(p => p.type === ATTRIBUTE && p.name === 'data-veriss')?.value?.content);
    if (items) {
      const content = (node.children ?? []).filter(c => !(c.type === TEXT && !c.content.trim()) && c.type !== COMMENT);
      if (content.length === 1 && content[0].type === ELEMENT && content[0].props.some(p => p.type === DIRECTIVE && p.name === 'for')) forItems.set(content[0], items);
      else templateErrors.push(itemsMisplaced(node.tag, items, 'v-for', node.loc.start.line));
    }
    // A class written on a child component's tag falls through to the child's root element, and that root carries this
    // component's scope attribute too: a scoped rule here for that class styles it (the boundary keeps the classes).
    const use = node.tagType === COMPONENT ? summaryUse(node) : null;
    if (use) {
      const mark = [{ html: boundary('component', node.tag, undefined, [], [], node.loc.start.line), choices: {} }];
      const parts = use.flatMap(([name, nodes]) => { const id = passedIds++; return [[{ html: `<!--isle-children:${id}${name === 'children' ? '' : ` slot=${name}`}-->`, choices: {} }], children(nodes), [{ html: `<!--/isle-children:${id}-->`, choices: {} }]]; });
      return parts.length ? product([mark, ...parts], limit) : mark;
    }
    if (node.tagType === COMPONENT && resolvable(node.tag)) { const child = composeChild(node, resolvable(node.tag), isRoot && singleRoot ? passed : null); if (child) return child; }
    if (node.tagType === COMPONENT) { unknown('U_VUE_COMPONENT', summarizedTags.has(tagKey(node.tag)) ? `child component <${node.tag}>: something on its tag reaches its root (a class, a style, an attribute that is not a prop, a directive), which its summary was made without, or the slot content passed is not read (a slot named by an expression, a slot template under v-if or v-for); check it with compose` : imports.has(tagKey(node.tag)) && !resolvable(node.tag) && file && stack.includes(imports.get(tagKey(node.tag))) ? `child component <${node.tag}> imports itself (directly or through others): it is not expanded in itself` : `child component <${node.tag}>: its markup is analysed with that component, not here`); let rootClasses = node.props.filter(p => p.type === ATTRIBUTE && p.name === 'class').flatMap(p => (p.value?.content ?? '').split(/\s+/).filter(Boolean));
      // A boundary holds at most 64 classes of at most 256 characters (veriss's tree limits): past that, none is kept
      // and the classes on the child's root are not checked (a truncated list would change which selectors match).
      if (rootClasses.length > 64 || rootClasses.some(c => c.length > 256)) { unknown('U_VUE_ROOT_CLASSES', `<${node.tag}> has ${rootClasses.length > 64 ? `${rootClasses.length} classes` : 'a class longer than 256 characters'} on its tag, more than a boundary holds: whether this component's selectors style the child's root is not checked`); rootClasses = []; }
      return [{ html: boundary('component', node.tag, ownsNoshift(node) ? 'noshift' : undefined, rootClasses, retiredOn(node.props.map(p => p.type === ATTRIBUTE ? p.name : p.arg?.content))), choices: {} }]; }
    if (node.tagType === SLOT) {
      // (ADR-0031 stage 5) A component's own <slot> with a written name and no fallback content: where a parent's markup
      // goes, by its name. Its fallback, a bound name, and a slot of a child expanded here (whose parent's markup is not
      // passed in) are Unknown.
      const nameProp = node.props.find(p => p.type === ATTRIBUTE && p.name === 'name'), bound = node.props.some(p => p.type === DIRECTIVE && p.name === 'bind' && (!p.arg || p.arg.content === 'name'));
      const fallback = (node.children ?? []).some(c => !(c.type === TEXT && !c.content.trim()) && c.type !== COMMENT);
      if (!compose && !bound && !fallback) { const name = nameProp?.value?.content; return [{ html: boundary('slot', !name || name === 'default' ? 'children' : name, undefined, [], [], node.loc.start.line), choices: {} }]; }
      unknown('U_VUE_SLOT', '<slot> content comes from the parent'); return [{ html: boundary('slot'), choices: {} }];
    }
    if (node.tag === 'component') { unknown('U_VUE_DYNAMIC_COMPONENT', '<component :is> has a dynamic tag'); return empty; }
    const statics = [], classes = [];
    // The sizing attributes of an img, video, source or iframe bound at run time, named in veriss's reserved
    // data-veriss-dynamic attribute: their size may be declared there, so an undeclared size is Unknown, not an error.
    const bound = [], bind = name => { if (['img', 'video', 'source', 'iframe'].includes(node.tag) && ['width', 'height', 'style'].includes(name) && !bound.includes(name)) bound.push(name); };
    let classLists = [{ classes: [], choices: {} }], show = null;
    const attrLists = []; let rawHTML = false;
    for (const p of node.props) {
      if (p.type === ATTRIBUTE) { if (p.name === 'class') classes.push(...(p.value?.content ?? '').split(/\s+/).filter(Boolean)); else statics.push(p.value ? ` ${p.name}="${escapeAttr(p.value.content)}"` : ` ${p.name}`); continue; }
      if (p.type !== DIRECTIVE || ['if', 'else-if', 'else', 'for', 'on', 'model', 'once', 'memo', 'cloak', 'pre'].includes(p.name)) continue;
      if (p.name === 'show') { show = p.exp.content; continue; }
      if (p.name === 'html') { unknown('U_VUE_HTML', 'v-html inserts markup that is not known statically'); rawHTML = true; continue; }
      if (p.name === 'text') { assumptions.add('v-text content is placeholder text; its size comes from the box contracts'); continue; }
      if (p.name !== 'bind' || !p.arg?.content) { unknown('U_VUE_DIRECTIVE', `v-${p.name} on <${node.tag}> is not modeled`); continue; }
      const attr = p.arg.content, expr = p.exp?.content ?? attr;
      if (attr === 'key') continue;
      if (attr === 'class') { const variants = classVariants(expr, p.exp?.loc.start.line); if (variants) classLists = classLists.flatMap(l => variants.map(v => { const choices = merge(l.choices, v.choices); return choices && { classes: [...l.classes, ...v.classes], choices }; })).filter(Boolean); continue; }
      if (attr === 'style') { unknown('U_VUE_DYNAMIC_STYLE', `<${node.tag}> has a dynamic :style`); bind('style'); continue; }
      let lit;
      try { lit = parseExpression(expr); } catch { lit = null; }
      if (lit?.type === 'ConditionalExpression' && [lit.consequent, lit.alternate].every(e => e.type === 'StringLiteral' || e.type === 'NumericLiteral')) {
        const cond = expr.slice(lit.test.start, lit.test.end);
        attrLists.push([true, false].map(v => ({ html: ` ${attr}="${escapeAttr(String((v ? lit.consequent : lit.alternate).value))}"`, choices: exprChoice(cond, v) })));
      } else if (lit?.type === 'StringLiteral' || lit?.type === 'NumericLiteral') statics.push(` ${attr}="${escapeAttr(String(lit.value))}"`);
      else { assumptions.add(`dynamic attribute ${attr} on <${node.tag}> is rendered with a non-empty placeholder value`); statics.push(` ${attr}="dynamic"`); bind(attr); }
    }
    if (bound.length) statics.push(` data-veriss-dynamic="${bound.join(' ')}"`);
    const own = [];
    for (const c of classLists) for (const a of product(attrLists)) {
      const choices = merge(c.choices, a.choices); if (!choices) continue;
      for (const shown of show ? [true, false] : [null]) {
        const all = shown === null ? choices : merge(choices, exprChoice(show, shown)); if (!all) continue;
        const list = [...classes, ...c.classes];
        const rootOf = isRoot && singleRoot ? passed : null, all_ = rootOf ? [...list, ...rootOf.classes] : list;
        const owned = compose && ownsNoshift(node) ? ' data-veriss-owner=""' : '';
        own.push({ open: `<${node.tag}${all_.length ? ` class="${escapeAttr(all_.join(' '))}"` : ''}${statics.join('')}${(rootOf?.attrs ?? []).map(([n, v]) => v === null ? ` ${n}` : ` ${n}="${escapeAttr(v)}"`).join('')}${a.html}${shown === false ? ' style="display: none"' : ''}${scopeId ? ` data-v-${scopeId}=""` : ''}${(rootOf?.scopes ?? []).map(id => ` data-v-${id}=""`).join('')}${owned}${here(node.loc.start.line)}>`, choices: all });
      }
    }
    if (node.tag === 'template' || node.tagType === TEMPLATE) return children(node.children, isRoot);
    const inner = voidTags.has(node.tag) ? empty : rawHTML ? [{ html: boundary('html'), choices: {} }] : children(node.children);
    const out = [];
    for (const o of own) for (const i of inner) { const choices = merge(o.choices, i.choices); if (choices) out.push({ html: `${o.open}${voidTags.has(node.tag) ? '' : `${i.html}</${node.tag}>`}`, choices }); }
    return out;
  }

  // v-for over one element: the item counts, every item taking the same choices.
  function withFor(node, render) {
    const dir = node.props.find(p => p.type === DIRECTIVE && p.name === 'for');
    if (!dir) return render();
    const key = `#for ${dir.exp?.content ?? ''}`;
    const items = forItems.get(node), { counts, assumption } = listItems(items, eachCounts, items ? `v-for="${dir.exp?.content ?? ''}"` : 'v-for');
    assumptions.add(assumption);
    const body = render();
    return counts.flatMap(n => body.map(v => ({ html: v.html.repeat(n), choices: merge(v.choices, choose(key, n)) }))).filter(v => v.choices);
  }

  function children(nodes, top = false) {
    const lists = [];
    const list = (nodes ?? []).filter(n => !(n.type === COMMENT) && !(n.type === TEXT && !n.content.trim()));
    for (let i = 0; i < list.length; i++) {
      const n = list[i];
      if (n.type === TEXT) { lists.push([{ html: escapeText(n.content), choices: {} }]); continue; }
      if (n.type === INTERPOLATION && defaultProps.has(n.content.content.trim().replace(/^props\./, ''))) { const name = n.content.content.trim().replace(/^props\./, ''); lists.push([{ html: escapeText(String(defaultProps.get(name))), choices: choose(`${name} given`, false) }, { html: '…', choices: choose(`${name} given`, true) }]); continue; }
      if (n.type === INTERPOLATION && literalProps.has(n.content.content.trim().replace(/^props\./, ''))) { const name = n.content.content.trim().replace(/^props\./, ''); lists.push(literalProps.get(name).map(value => ({ html: escapeText(String(value)), choices: choose(name, value) }))); continue; }
      if (n.type === INTERPOLATION) { assumptions.add('{{ interpolation }} text is placeholder text; its size comes from the box contracts'); lists.push([{ html: '…', choices: {} }]); continue; }
      if (n.type !== ELEMENT) continue;
      const directive = name => n.props.find(p => p.type === DIRECTIVE && p.name === name);
      if (directive('if')) {
        // A v-if chain: branch k holds when its condition does and every earlier one does not.
        const chain = [n];
        while (list[i + 1]?.type === ELEMENT && list[i + 1].props.some(p => p.type === DIRECTIVE && ['else-if', 'else'].includes(p.name))) chain.push(list[++i]);
        const variants = [];
        let earlier = {};
        for (const b of chain) {
          const cond = b.props.find(p => p.type === DIRECTIVE && ['if', 'else-if'].includes(p.name));
          const taken = cond ? merge(earlier, exprChoice(cond.exp.content, true)) : earlier;
          if (taken) for (const v of withFor(b, () => element(b, top))) { const choices = merge(v.choices, taken); if (choices) variants.push({ html: v.html, choices }); }
          if (!cond) { earlier = null; break; }
          earlier = merge(earlier, exprChoice(cond.exp.content, false));
          if (!earlier) break;
        }
        if (earlier) variants.push({ html: '', choices: earlier });
        lists.push(variants);
        continue;
      }
      lists.push(withFor(n, () => element(n, top)));
    }
    return product(lists, limit);
  }

  // The child's states in place of its tag, every choice named under the tag. A class on the tag falls through to the
  // child's single root (Vue does not pass it to a fragment: then it is Unknown, as is any other attribute it would get).
  function composeChild(tagNode, target, inherited) {
    let source_;
    source_ = readFile(target);
    if (source_ === null) return null;
    const statics = tagNode.props.filter(p => p.type === ATTRIBUTE);
    const classes = statics.filter(p => p.name === 'class').flatMap(p => (p.value?.content ?? '').split(/\s+/).filter(Boolean));
    const attrs = statics.filter(p => !['class', 'key'].includes(p.name) && !(p.name === 'data-veriss' && declaresNoshift(p.value?.content))).map(p => [p.name, p.value ? p.value.content : null]);
    const bound = tagNode.props.filter(p => p.type === DIRECTIVE && p.name === 'bind' && p.arg?.content && p.arg.content !== 'key').map(p => p.arg.content);
    // v-bind="obj" passes the object's keys, which are not read: Unknown like the other directives on the tag
    const spread = tagNode.props.some(p => p.type === DIRECTIVE && p.name === 'bind' && !p.arg);
    const directives = tagNode.props.filter(p => p.type === DIRECTIVE && !['if', 'else-if', 'else', 'for', 'on', 'model', 'bind', 'slot', 'once', 'memo'].includes(p.name)).map(p => p.name).concat(spread ? ['bind'] : []);
    // An instance's choices are its own: two tags of one component are named apart (Toggle, Toggle#2); the items of a
    // v-for are one tag, and take the same choices (as for elements).
    if (!instances.has(tagNode)) instances.set(tagNode, [...instances.keys()].filter(n => n.tag === tagNode.tag).length + 1);
    const n = instances.get(tagNode), prefix = n > 1 ? `${tagNode.tag}#${n}` : tagNode.tag;
    const root = { classes: [...classes, ...(inherited?.classes ?? [])], attrs: [...attrs, ...(inherited?.attrs ?? [])], bound, directives, scopes: [...(inherited?.scopes ?? []), ...(scopeId ? [scopeId] : [])] };
    // (A child expanded here expands its own children: its summary is not used inside the expansion.)
    const child = expandVue(source_, { maxStates, eachCounts, sourceLines, file: target, composeChildren: Boolean(composeChildren), readFile, compose: { stack, at: compose?.at ?? tagNode.loc.start.line, tag: tagNode.tag, root } });
    const name = `<${tagNode.tag}> (${pathMod.basename(target)})`;
    if (child.compileErrors.length || !child.states.length || child.unknowns.some(u => u.code === 'U_VUE_STYLE')) return null;
    // noshift on the tag declares a contract on the child's element: the child's to declare (E_SCOPE_CONTRACT).
    if (ownsNoshift(tagNode)) templateErrors.push({ code: 'E_SCOPE_CONTRACT', line: tagNode.loc.start.line, message: `noshift on <${tagNode.tag}> declares a contract on another component's element: declare it inside ${tagNode.tag} (its own states), or wrap <${tagNode.tag}> in an element of this component and mark that` });
    if ((classes.length || attrs.length) && !child.singleRoot) unknown('U_VUE_FALLTHROUGH', `${name} has more than one root element, so the attributes on its tag (${[...classes.length ? ['class'] : [], ...attrs.map(([a]) => a)].join(', ')}) are not passed to it`);
    for (const u of child.unknowns) unknown(u.code, `${name}: ${u.message}`);
    for (const a of child.assumptions) assumptions.add(a);
    for (const e of child.templateErrors) templateErrors.push({ ...e, line: compose?.at ?? tagNode.loc.start.line, message: `${name}: ${e.message}${e.line ? ` (inside ${pathMod.basename(target)}:${e.line})` : ''}` });
    childCSS.push(...child.childCSS, child.css);
    for (const [k, v] of child.cssModuleNames ?? []) childNames.set(k, v);
    for (const [k, o] of child.childKeys) childKeys.set(`${prefix}.${k}`, `${prefix}.${o}`);
    for (const st of child.states) for (const k of Object.keys(st.choices)) if (!child.childKeys.has(k)) childKeys.set(`${prefix}.${k}`, prefix);
    assumptions.add(`child components are checked with every state of their own (the props passed to them do not narrow it)`);
    const own = o => ` data-veriss-owner="${prefix}${o ? `.${o}` : ''}"`;
    return child.states.map(st => ({ html: st.html.replace(/ data-veriss-owner="([^"]*)"/g, (m, o) => own(o)), choices: Object.fromEntries(Object.entries(st.choices).map(([k, v]) => [`${prefix}.${k}`, v])) }));
  }
  const top = descriptor.template ? descriptor.template.ast.children.filter(n => n.type === ELEMENT) : [];
  const singleRoot = top.length >= 1 && top.every((n, i) => i === 0 ? !n.props.some(p => p.type === DIRECTIVE && p.name === 'for') : n.props.some(p => p.type === DIRECTIVE && ['else-if', 'else'].includes(p.name)));
  const states = descriptor.template ? children(descriptor.template.ast.children, true).filter(v => literalChoicesAgree(v.choices, literalProps)).map(v => ({ html: v.html.trim(), choices: v.choices })) : [];
  if (!descriptor.template) unknown('U_VUE_TEMPLATE', 'the SFC has no <template>');
  // <style scoped> hashes the styled element of each selector, not its ancestors; :deep, :slotted and :global reach past
  // the component (E_SCOPE_ESCAPE). A plain <style> is global CSS: its selectors are not pinned to this component.
  // A component may have a scoped and a plain <style>: each sheet is judged by its own mode (lines of the joined CSS).
  let line = 1;
  const ranges = sheets.map(s => { const lines = unscopeVueCSS(s.content).split('\n').length, range = { mode: s.scoped ? 'scoped' : 'global', from: line, to: line + lines - 1 }; line += lines; return range; });
  // The CSS modules' rules come after the other sheets: CSS for the whole page (mode global) whose classes the component
  // owns, so a rule with none of them is E_SCOPE_GLOBAL.
  const lowered = cm?.blocks.length ? lowerNested(cm.blocks) : null;
  const moduleCSS = [lowered?.css, cm?.css].filter(Boolean).join('\n');
  const moduleRange = moduleCSS ? { mode: 'global', from: css ? css.split('\n').length + 1 : 1, to: (css ? css.split('\n').length : 0) + moduleCSS.split('\n').length } : null;
  const allRanges = moduleRange ? [...ranges, moduleRange] : ranges;
  const scope = { mode: sheets.every(s => s.scoped) ? 'scoped' : 'global', owned: cm?.classes ?? [], escapes: [...sheets.flatMap(s => scopeEscapes(s.content, ['deep', 'slotted', 'global'])), ...(cm?.escapes ?? [])], ...(moduleRange || new Set(ranges.map(r => r.mode)).size > 1 ? { sheets: allRanges } : {}) };
  const names = new Map([...childNames, ...(cm?.names ?? [])]);
  // Composed, the children's choices multiply the states, and many give the same markup (a list of 0 items, whatever
  // its item's choices): one analysis each. (Alone, every state is kept, as before.)
  // (Each kept state lists the choices of the states it stands for, alike: noshift pairs states by them.)
  const byHtml = new Map();
  for (const st of states) { const kept = byHtml.get(st.html); if (kept) kept.alike.push(st.choices); else byHtml.set(st.html, { ...st, alike: [] }); }
  const out = composed ? [...byHtml.values()].map(({ alike, ...st }) => alike.length ? { ...st, alike } : st) : states;
  return { states: out, css: moduleCSS ? (css ? `${css}\n${moduleCSS}` : moduleCSS) : css, unknowns, assumptions: [...assumptions], scope, compileErrors, ...(scopeId && !composed ? { aloneScope: scopeId } : {}), templateErrors, childCSS, singleRoot, childKeys, ...(lowered ? { styleMap: lowered.map, styleCSS: lowered.css } : {}), ...(names.size ? { cssModuleNames: names } : {}) };
}

/** Analyse every template state of a Vue SFC (options: veriss options, pageCSS, page, maxStates, eachCounts). */
export function analyzeVue(source, { maxStates, eachCounts, sourceLines, file, compose = false, summaries, plainInPage, readFile = fsRead, store, ...options } = {}) {
  // ADR-0031 stage 5: with the file (and node:fs), the .vue components it imports are summarized from the leaves and
  // each tag is checked by its child's summary. A tag the summary does not stand for (something on it falls through to
  // the child's root), and one whose size the parent's layout asks for (U_LAYOUT_CHILD_SIZE), is expanded instead
  // (ADR-0022). compose: true expands every child, as before; summaries: false turns the summaries off.
  if (file && summaries === undefined && !compose && node('node:fs')) return analyzeVueGraph(source, { maxStates, eachCounts, sourceLines, file, readFile, store, ...options });
  const given = summaries && typeof summaries === 'object' ? summaries : {};
  const composeChildren = compose === true ? true : compose instanceof Set ? compose : false;
  const { compileErrors, childCSS, singleRoot, childKeys, styleMap, styleCSS, cssModuleNames, aloneScope, ...expanded } = expandVue(source, { maxStates, eachCounts, sourceLines, file, composeChildren, summaries: Object.keys(given), plainInPage, scopeAlone: true, readFile });
  // The children's CSS is loaded before the parent's (Vite injects a module's styles as it is imported): it is CSS of the
  // page around this component, not the component's own (its selectors are the children's to check).
  const pageCSS = childCSS.length ? `${options.pageCSS ?? ''}\n${childCSS.join('\n')}` : options.pageCSS ?? '';
  const result = analyzeStates(childKeys.size ? { ...expanded, childChoices: Object.fromEntries(childKeys) } : expanded, { ...options, pageCSS, summaries: given });
  // The CSS modules' rules are reported at their lines in the SFC (the component's CSS follows the page's on a line of
  // its own), and their classes as written (.card, not the renamed .cm-Card-card).
  if (styleMap) {
    const all = `${pageCSS}\n${expanded.css}`, offset = all.slice(0, all.lastIndexOf(styleCSS)).split('\n').length - 1;
    if (result.selectors) result.selectors = { ...result.selectors, warnings: relocateSelectorWarnings(result.selectors.warnings, styleMap, { offset }) };
    result.findings = relocateFindings(result.findings, styleMap, { offset });
  }
  if (cssModuleNames) {
    const scoped = new RegExp(`\\b(?:${[...cssModuleNames.keys()].sort((a, b) => b.length - a.length).map(c => c.replace(/[-]/g, '\\-')).join('|')})(?![\\w-])`, 'g');
    const plain = text => typeof text === 'string' ? text.replace(scoped, c => cssModuleNames.get(c)) : text;
    result.findings = result.findings.map(f => ({ ...f, message: plain(f.message) }));
    if (result.selectors) result.selectors = { ...result.selectors, warnings: result.selectors.warnings.map(w => ({ ...w, message: plain(w.message) })) };
  }
  // (Scoped alone for the cascade only: what is reported names the markup and the selectors as written.)
  if (aloneScope) unscopeResult(result, aloneScope);
  return compileErrors.length ? { ...result, status: 'violated', compileErrors } : result;
}

// The attribute a component checked alone was scoped with, out of its result: its states' markup, the selectors of its
// warnings and of its findings, and the messages that quote them.
function unscopeResult(result, id) {
  const attribute = new RegExp(` data-v-${id}=""`, 'g'), selector = new RegExp(`\\[data-v-${id}\\]`, 'g');
  const plain = text => typeof text === 'string' ? text.replace(selector, '') : text;
  for (const st of result.states ?? []) if (typeof st.html === 'string') st.html = st.html.replace(attribute, '');
  if (result.selectors?.warnings) result.selectors = { ...result.selectors, warnings: result.selectors.warnings.map(w => ({ ...w, selector: plain(w.selector), message: plain(w.message) })) };
  result.findings = (result.findings ?? []).map(f => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, k === 'html' && typeof v === 'string' ? v.replace(attribute, '') : plain(v)])));
  result.unknowns = (result.unknowns ?? []).map(u => ({ ...u, message: plain(u.message) }));
}

// The graph of .vue components (ADR-0031 stage 5): each SFC's component tags and the .vue file each imports it from.
// The plain (not scoped, not module) <style> blocks of every component in the graph are CSS of the page (Vite injects
// them all), after the page CSS given, in the order the modules are evaluated: a module's imports (in their order)
// before itself, each once. Every node is analysed in that one cascade.
function analyzeVueGraph(source, { file, readFile, store, ...options }) {
  const path = node('node:path');
  // With a store (ADR-0032), the files are its inputs and the file checked is the source given; without one, each file is
  // read once for this check.
  if (store) store.set(file, source);
  const sources = new Map([[file, source]]);
  const read = store ? f => store.read(f) : f => { if (!sources.has(f)) sources.set(f, readFile(f)); return sources.get(f); };
  const descriptors = new Map();
  const descriptorOf = f => { if (!descriptors.has(f)) { let d = null; try { const out = parse(read(f) ?? ''); d = out.errors.length ? null : out.descriptor; } catch { /* not parsed */ } descriptors.set(f, d); } return descriptors.get(f); };
  const components = n => (n.children ?? []).flatMap(c => c.type === ELEMENT ? [...(c.tagType === COMPONENT ? [c.tag] : []), ...components(c)] : []);
  const nodeOf = f => {
    const d = descriptorOf(f);
    if (!d) return { tags: new Map(), error: { code: 'U_SUMMARY_MODULE', box: 'component', message: `${path.basename(f)} is not read or does not parse` } };
    const imports = vueImports(d.scriptSetup, f), tags = new Map();
    for (const tag of d.template ? components(d.template.ast) : []) { const target = imports.get(tagKey(tag)); tags.set(tag, target && read(target) !== null ? { file: target, name: 'default' } : null); }
    return { tags, source: read(f) };
  };
  // The global sheets of the graph, by the file that declares them: a post-order walk of the .vue imports from this file
  // (an import not rendered is loaded too), each module's sheets in its order, as Vite loads them (measured on a build:
  // the child's plain and scoped sheets, then the parent's). (The entry comes last: its own sheets stay its CSS.)
  // late: a plain sheet written after a scoped one of its file, which loads after that component's scoped CSS.
  const globals = [], order = [], seen = new Set();
  const walk = f => {
    if (seen.has(f)) return; seen.add(f);
    const d = descriptorOf(f); if (!d) return;
    for (const target of vueImports(d.scriptSetup, f).values()) if (read(target) !== null) walk(target);
    order.push(f);
    let scopedBefore = false;
    for (const st of d.styles) { if (st.scoped) scopedBefore = true; else if (!st.module) globals.push({ file: f, css: st.content, late: scopedBefore }); }
  };
  walk(file);
  const join = sheets => [...sheets.map(g => g.css)].filter(Boolean).join('\n');
  const cascade = except => [options.pageCSS ?? '', join(globals.filter(g => g.file !== except))].filter(Boolean).join('\n');
  const shared = { ...options, pageCSS: cascade(file) };
  // A node's summary is made where its CSS loads: the sheets of the modules loaded before it are the page's before its
  // CSS, those loaded after it (its parents') the page's after (laterCSS), so a parent's plain rule of the same weight
  // wins over the child's as in the browser. (These are each node's options, which key its summary in a store.)
  const at = f => order.indexOf(f);
  const nodeOptions = f => ({
    pageCSS: [options.pageCSS ?? '', join(globals.filter(g => at(g.file) < at(f) || (g.file === f && !g.late)))].filter(Boolean).join('\n'),
    laterCSS: join(globals.filter(g => at(g.file) > at(f) || (g.file === f && g.late))),
  });
  const nodes = { ...shared, pageCSS: cascade(null) };
  const graph = summarizeGraph({ entry: { file, name: 'default' }, nodeOf, options: nodes, nodeOptions, label: f => path.relative(path.dirname(file), f), store,
    analyze: (f, _name, more) => analyzeVue(read(f), { ...nodes, ...more, plainInPage: true, file: f, readFile: read }) });
  const given = Object.fromEntries([...graph.tags.get(graph.entry)].filter(([, child]) => graph.summaries.has(child)).map(([tag, child]) => [tag, graph.summaries.get(child)]));
  // (Not expanded where the summary does not stand for the tag, or the layout asks for the child's size: those stay
  // Unknown. Expanding is compose's: on examples/vue-app it took App.vue from under a second to minutes.)
  return analyzeVue(source, { ...shared, file, summaries: given, readFile: read });
}
