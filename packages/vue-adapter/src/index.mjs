// Vue 3 SFC adapter for veriss. The template's branches are choices: v-if / v-else-if / v-else chains,
// v-show (display: none when false), :class objects, arrays and literal conditionals, literal-conditional bindings
// of other attributes, and v-for item counts. Every combination is analysed by the core (adapter-core), the same way
// as the Svelte adapter. A condition is named by its expression source; !x negates x.
//
// Unknown (never verified): child components, <slot>, v-html, <component :is>, a dynamic :class or :style that is
// not a literal shape, <style module>, and more states than maxStates. Scoped styles are unscoped (:deep(x) and
// :slotted(x) become x, and a selector holding :global(x) becomes x, as Vue compiles it): analysed alone, a component's scoped selectors match its own elements.
import { parse } from 'vue/compiler-sfc';
import { parseExpression, parse as parseScript } from '@babel/parser';
import { product, merge, choose, conditionKey, analyzeStates, scopeEscapes, boundary, literalUnionProps, propsMembers, literalChoicesAgree, authoredItems, listItems, itemsMisplaced } from 'veriss-adapter-core';

const ELEMENT = 1, TEXT = 2, COMMENT = 3, INTERPOLATION = 5, ATTRIBUTE = 6, DIRECTIVE = 7;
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

export function expandVue(source, { maxStates = 64, eachCounts = [0, 1, 2], sourceLines = false } = {}) {
  const { descriptor, errors } = parse(source);
  const unknowns = [], assumptions = new Set(), templateErrors = [], forItems = new Map();
  const unknown = (code, message) => { if (!unknowns.some(u => u.message === message)) unknowns.push({ code, message }); };
  // The SFC parser's errors (a missing end tag) mean it does not build: compile errors (E_ADAPTER_COMPILE in lint). The
  // parser recovers, and the template it recovered is still analysed.
  const compileErrors = errors.map(e => ({ message: e.message ?? String(e), line: e.loc?.start.line, column: e.loc?.start.column }));
  for (const style of descriptor.styles) if (style.module) unknown('U_VUE_CSS_MODULE', '<style module> class names come from $style at run time');
  // A preprocessor's <style lang="scss|sass|less|stylus"> is read as it is written, as CSS, never compiled: what only the
  // preprocessor understands ($variables, mixins, @use) is not checked.
  for (const style of descriptor.styles) if (style.lang && !['css', 'postcss'].includes(style.lang)) unknown('U_VUE_STYLE_LANG', `<style lang="${style.lang}"> is read as plain CSS, not compiled: its ${style.lang} syntax ($variables, mixins, @use, nesting rules of its own) is not checked`);
  const css = descriptor.styles.filter(s => !s.module).map(s => unscopeVueCSS(s.content)).join('\n');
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

  // :class (and static class) to class-list variants.
  function classVariants(expr) {
    let node;
    try { node = parseExpression(expr); } catch { unknown('U_VUE_DYNAMIC_CLASS', `:class="${expr}" does not parse`); return null; }
    const of = n => {
      if (n.type === 'StringLiteral') return [{ classes: n.value.split(/\s+/).filter(Boolean), choices: {} }];
      if (n.type === 'ObjectExpression') {
        let acc = [{ classes: [], choices: {} }];
        for (const p of n.properties) {
          if (p.type !== 'ObjectProperty' || p.computed) return null;
          const name = p.key.type === 'Identifier' ? p.key.name : p.key.type === 'StringLiteral' ? p.key.value : null;
          if (name === null) return null;
          const cond = expr.slice(p.value.start, p.value.end);
          const next = [];
          for (const left of acc) for (const on of [true, false]) { const choices = merge(left.choices, exprChoice(cond, on)); if (choices) next.push({ classes: on ? [...left.classes, ...name.split(/\s+/)] : left.classes, choices }); }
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

  function element(node) {
    // items: <min>..<max> in its data-veriss attribute bounds the v-for element that is its whole content.
    const items = authoredItems(node.props.find(p => p.type === ATTRIBUTE && p.name === 'data-veriss')?.value?.content);
    if (items) {
      const content = (node.children ?? []).filter(c => !(c.type === TEXT && !c.content.trim()) && c.type !== COMMENT);
      if (content.length === 1 && content[0].type === ELEMENT && content[0].props.some(p => p.type === DIRECTIVE && p.name === 'for')) forItems.set(content[0], items);
      else templateErrors.push(itemsMisplaced(node.tag, items, 'v-for', node.loc.start.line));
    }
    // A class written on a child component's tag falls through to the child's root element, and that root carries this
    // component's scope attribute too: a scoped rule here for that class styles it (the boundary keeps the classes).
    if (node.tagType === COMPONENT) { unknown('U_VUE_COMPONENT', `child component <${node.tag}>: its markup is analysed with that component, not here`); let rootClasses = node.props.filter(p => p.type === ATTRIBUTE && p.name === 'class').flatMap(p => (p.value?.content ?? '').split(/\s+/).filter(Boolean));
      // A boundary holds at most 64 classes of at most 256 characters (veriss's tree limits): past that, none is kept
      // and the classes on the child's root are not checked (a truncated list would change which selectors match).
      if (rootClasses.length > 64 || rootClasses.some(c => c.length > 256)) { unknown('U_VUE_ROOT_CLASSES', `<${node.tag}> has ${rootClasses.length > 64 ? `${rootClasses.length} classes` : 'a class longer than 256 characters'} on its tag, more than a boundary holds: whether this component's selectors style the child's root is not checked`); rootClasses = []; }
      return [{ html: boundary('component', node.tag, node.props.some(p => p.name === 'data-noshift' || p.arg?.content === 'data-noshift') ? 'data-noshift' : undefined, rootClasses), choices: {} }]; }
    if (node.tagType === SLOT) { unknown('U_VUE_SLOT', '<slot> content comes from the parent'); return [{ html: boundary('slot'), choices: {} }]; }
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
      if (attr === 'class') { const variants = classVariants(expr); if (variants) classLists = classLists.flatMap(l => variants.map(v => { const choices = merge(l.choices, v.choices); return choices && { classes: [...l.classes, ...v.classes], choices }; })).filter(Boolean); continue; }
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
        own.push({ open: `<${node.tag}${list.length ? ` class="${escapeAttr(list.join(' '))}"` : ''}${statics.join('')}${a.html}${shown === false ? ' style="display: none"' : ''}${sourceLines ? ` data-src-line="${node.loc.start.line}"` : ''}>`, choices: all });
      }
    }
    if (node.tag === 'template' || node.tagType === TEMPLATE) return children(node.children);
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

  function children(nodes) {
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
          if (taken) for (const v of withFor(b, () => element(b))) { const choices = merge(v.choices, taken); if (choices) variants.push({ html: v.html, choices }); }
          if (!cond) { earlier = null; break; }
          earlier = merge(earlier, exprChoice(cond.exp.content, false));
          if (!earlier) break;
        }
        if (earlier) variants.push({ html: '', choices: earlier });
        lists.push(variants);
        continue;
      }
      lists.push(withFor(n, () => element(n)));
    }
    return product(lists, limit);
  }

  const states = descriptor.template ? children(descriptor.template.ast.children).filter(v => literalChoicesAgree(v.choices, literalProps)).map(v => ({ html: v.html.trim(), choices: v.choices })) : [];
  if (!descriptor.template) unknown('U_VUE_TEMPLATE', 'the SFC has no <template>');
  // <style scoped> hashes the styled element of each selector, not its ancestors; :deep, :slotted and :global reach past
  // the component (E_SCOPE_ESCAPE). A plain <style> is global CSS: its selectors are not pinned to this component.
  const sheets = descriptor.styles.filter(s => !s.module);
  // A component may have a scoped and a plain <style>: each sheet is judged by its own mode (lines of the joined CSS).
  let line = 1;
  const ranges = sheets.map(s => { const lines = unscopeVueCSS(s.content).split('\n').length, range = { mode: s.scoped ? 'scoped' : 'global', from: line, to: line + lines - 1 }; line += lines; return range; });
  const scope = { mode: sheets.every(s => s.scoped) ? 'scoped' : 'global', owned: [], escapes: sheets.flatMap(s => scopeEscapes(s.content, ['deep', 'slotted', 'global'])), ...(new Set(ranges.map(r => r.mode)).size > 1 ? { sheets: ranges } : {}) };
  return { states, css, unknowns, assumptions: [...assumptions], scope, compileErrors, templateErrors };
}

/** Analyse every template state of a Vue SFC (options: veriss options, pageCSS, page, maxStates, eachCounts). */
export function analyzeVue(source, { maxStates, eachCounts, sourceLines, ...options } = {}) {
  const { compileErrors, ...expanded } = expandVue(source, { maxStates, eachCounts, sourceLines });
  const result = analyzeStates(expanded, options);
  return compileErrors.length ? { ...result, status: 'violated', compileErrors } : result;
}
