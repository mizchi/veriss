// Svelte 5 component adapter for veriss.
//
// A component is a family of DOM trees: every {#if} branch, class: directive and {#each} item count is a choice. The
// adapter enumerates the combinations (bounded), renders each as HTML, and runs the generic analysis on each one.
// It is an adapter in the sense of AGENTS.md: the verifier core knows nothing of Svelte.
//
// Choices with the same expression source are the same condition ({#if open} … class:active={open}); `!x` is the
// negation of `x`. Other correlations between conditions are not known, so the enumeration may include states the
// component can never reach (an over-approximation: a violation may be in an unreachable state; a verified result
// holds for every enumerated state). {#each} is checked at the item counts in `eachCounts`, all items taking the
// same choices — a finite model, recorded in the report's `coverage`.
//
// Unknown (never verified): child components, {@html}, {@render}, <slot>, dynamic class={…} that is not a literal
// conditional, style: directives and style={…}, <svelte:element>, and more states than `maxStates`.
import { parse } from 'svelte/compiler';
import { stripVerissRules, authoredItems } from 'veriss';
import { listItems, itemsMisplaced, declaresNoshift, retiredOn } from 'veriss-adapter-core';
import { summarizeGraph, analyzeStates, notCompiled, scopeEscapes, boundary, literalUnionProps, propsMembers, literalChoicesAgree } from 'veriss-adapter-core';

const escapeText = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeAttr = s => escapeText(s).replace(/"/g, '&quot;');
const voidTags = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);

// The condition key of an expression: its source text, with a leading ! turned into a negation.
function condition(source, node) {
  let text = source.slice(node.start, node.end).trim(), negate = false;
  while (text.startsWith('!') && !text.startsWith('!=')) { negate = !negate; text = text.slice(1).trim(); }
  if (/^\(.*\)$/.test(text)) text = text.slice(1, -1).trim();
  return { key: text, negate };
}

/**
 * Enumerate the component's trees.
 * @returns {{ states: { html: string, choices: Record<string, unknown> }[], css: string, unknowns: { code: string, message: string }[], assumptions: string[] }}
 */
export function expandSvelte(source, { maxStates = 64, eachCounts = [0, 1, 2], sourceLines = false, summaries = {} } = {}) {
  // summaries: tag → the names of the child's slots, for the tags checked by their child's summary (ADR-0031).
  const ast = parse(source, { modern: true });
  const unknowns = [], assumptions = new Set(), templateErrors = [];
  const unknown = (code, message) => { if (!unknowns.some(u => u.message === message)) unknowns.push({ code, message }); };
  const css = ast.css ? source.slice(ast.css.content.start, ast.css.content.end) : '';
  // Props typed as literal unions (let { status }: { status: 'Active' | 'Pending' } = $props()): their text is each value.
  const script = ast.instance?.content.body ?? [];
  const propsDecl = script.flatMap(stmt => stmt.type === 'VariableDeclaration' ? stmt.declarations : []).find(d => d.init?.type === 'CallExpression' && d.init.callee.name === '$props' && d.id.type === 'ObjectPattern');
  // The props a snippet may come in by, local binding → prop name ({@render header()}: header is a slot of that name;
  // children the default one). A prop with a default is left out: when the caller passes none, the default renders.
  const snippetProps = new Map((propsDecl?.id.properties ?? []).filter(p => p.type === 'Property' && p.key.type === 'Identifier' && p.value.type === 'Identifier').map(p => [p.value.name, p.key.name]));
  const propsObject = script.flatMap(stmt => stmt.type === 'VariableDeclaration' ? stmt.declarations : []).find(d => d.init?.type === 'CallExpression' && d.init.callee.name === '$props' && d.id.type === 'Identifier')?.id.name;
  const lineOf = n => source.slice(0, n.start).split('\n').length;
  let passedIds = 0;
  const plainProps = new Set((propsDecl?.id.properties ?? []).filter(p => p.type === 'Property' && p.key.type === 'Identifier' && (p.value.type === 'Identifier' && p.value.name === p.key.name)).map(p => p.key.name));
  const literalProps = literalUnionProps(propsMembers(propsDecl?.id.typeAnnotation?.typeAnnotation, script), name => plainProps.has(name), script);
  // A prop with a literal default (let { label = 'Save changes' } = $props()): when the caller leaves it out, its text is
  // that default — a state of its own, measured, beside the placeholder for any other value.
  const defaultProps = new Map((propsDecl?.id.properties ?? []).filter(p => p.type === 'Property' && p.key.type === 'Identifier' && p.value.type === 'AssignmentPattern' && p.value.left.type === 'Identifier' && p.value.left.name === p.key.name && p.value.right.type === 'Literal' && ['string', 'number'].includes(typeof p.value.right.value) && !literalProps.has(p.key.name)).map(p => [p.key.name, p.value.right.value]));
  if (defaultProps.size) assumptions.add(`props with a literal default (${[...defaultProps.keys()].join(', ')}) are checked with that default and with placeholder text for any other value`);
  if (literalProps.size) assumptions.add(`text of props typed as literal unions (${[...literalProps.keys()].join(', ')}) is each of their values`);

  // Each render function returns variants: [{ html, choices }] where choices maps condition keys to values; a
  // variant is dropped when it contradicts a choice already made (the same condition taken both ways).
  const merge = (a, b) => { const out = { ...a }; for (const [k, v] of Object.entries(b)) { if (k in out && out[k] !== v) return null; out[k] = v; } return out; };
  const product = (lists) => {
    let acc = [{ html: '', choices: {} }];
    for (const list of lists) {
      const next = [];
      for (const left of acc) for (const right of list) { const choices = merge(left.choices, right.choices); if (choices) next.push({ html: left.html + right.html, choices }); }
      acc = next;
      if (acc.length > maxStates) { unknown('U_SVELTE_STATES', `more than ${maxStates} template states; raise maxStates or split the component`); return acc.slice(0, maxStates); }
    }
    return acc;
  };
  const choose = (key, value) => ({ [key]: value });

  function attributes(node) {
    // Static attributes, class: directives (a choice each) and literal-conditional class={a ? 'x' : 'y'}.
    const statics = [], classVariants = [[{ html: '', choices: {} }]], attrVariants = [];
    // The sizing attributes of an img, video, source or iframe bound at run time, named in veriss's reserved
    // data-veriss-dynamic attribute: their size may be declared there, so an undeclared size is Unknown, not an error.
    const bound = [], bind = name => { if (['img', 'video', 'source', 'iframe'].includes(node.name) && ['width', 'height', 'style'].includes(name) && !bound.includes(name)) bound.push(name); };
    let classes = [];
    for (const attr of node.attributes) {
      if (attr.type === 'Attribute') {
        if (attr.value === true) { statics.push(` ${attr.name}`); continue; }
        const parts = Array.isArray(attr.value) ? attr.value : [attr.value];
        if (parts.every(p => p.type === 'Text')) {
          const value = parts.map(p => p.data).join('');
          if (attr.name === 'class') classes.push(...value.split(/\s+/).filter(Boolean)); else statics.push(` ${attr.name}="${escapeAttr(value)}"`);
          continue;
        }
        if (attr.name === 'class') {
          const expr = parts.length === 1 && parts[0].type === 'ExpressionTag' ? parts[0].expression : null;
          if (expr?.type === 'ConditionalExpression' && [expr.consequent, expr.alternate].every(e => e.type === 'Literal' && typeof e.value === 'string')) {
            const { key, negate } = condition(source, expr.test);
            classVariants.push([true, false].map(v => ({ html: (v !== negate ? expr.consequent.value : expr.alternate.value), choices: choose(key, v) })));
            continue;
          }
          unknown('U_SVELTE_DYNAMIC_CLASS', `<${node.name}> has a dynamic class={…}: its classes are not known`);
          continue;
        }
        if (attr.name === 'style') { unknown('U_SVELTE_DYNAMIC_STYLE', `<${node.name}> has a dynamic style attribute`); bind('style'); continue; }
        // A literal conditional (dir={rtl ? 'rtl' : 'ltr'}) is a choice between its two values.
        const literal = parts.length === 1 && parts[0].type === 'ExpressionTag' ? parts[0].expression : null;
        if (literal?.type === 'ConditionalExpression' && [literal.consequent, literal.alternate].every(e => e.type === 'Literal' && ['string', 'number'].includes(typeof e.value))) {
          const { key, negate } = condition(source, literal.test);
          attrVariants.push([true, false].map(v => ({ html: ` ${attr.name}="${escapeAttr(String(v !== negate ? literal.consequent.value : literal.alternate.value))}"`, choices: choose(key, v) })));
          continue;
        }
        // Another attribute with an expression: rendered with a placeholder value (recorded as an assumption).
        assumptions.add(`dynamic attribute ${attr.name} on <${node.name}> is rendered with a non-empty placeholder value`);
        statics.push(` ${attr.name}="dynamic"`);
        bind(attr.name);
      } else if (attr.type === 'ClassDirective') {
        const { key, negate } = attr.expression ? condition(source, attr.expression) : { key: attr.name, negate: false };
        classVariants.push([true, false].map(v => ({ html: v !== negate ? attr.name : '', choices: choose(key, v) })));
      } else if (attr.type === 'StyleDirective') { unknown('U_SVELTE_DYNAMIC_STYLE', `<${node.name}> has a style:${attr.name} directive`); bind('style'); }
      else if (attr.type === 'SpreadAttribute') unknown('U_SVELTE_SPREAD', `<${node.name}> spreads attributes; its classes and attributes are not known`);
      // on:/onclick= handlers, bind:, use:, transition: do not change the static tree.
    }
    if (bound.length) statics.push(` data-veriss-dynamic="${bound.join(' ')}"`);
    // Class choices and attribute choices combine; an attribute variant's text joins the static attributes.
    const tagged = [...classVariants.slice(1).map(list => list.map(v => ({ ...v, kind: 'class' }))), ...attrVariants.map(list => list.map(v => ({ ...v, kind: 'attr' })))];
    const combos = [{ classes: [], attrs: '', choices: {} }];
    let acc = combos;
    for (const list of tagged) {
      const next = [];
      for (const left of acc) for (const right of list) { const choices = merge(left.choices, right.choices); if (choices) next.push({ classes: right.kind === 'class' ? [...left.classes, ...right.html.split(/\s+/).filter(Boolean)] : left.classes, attrs: right.kind === 'attr' ? left.attrs + right.html : left.attrs, choices }); }
      acc = next;
    }
    return acc.map(v => ({ choices: v.choices, classList: [...classes, ...v.classes], statics: statics.join('') + v.attrs }));
  }

  // ADR-0031 stage 5: the markup a tag passes to each slot of a child checked by its summary: [name, nodes]. Svelte
  // passes nothing to the child's root (a class is a prop like any other), but a --custom property on the tag sets it on
  // a wrapper around the child, and a snippet passed as an attribute named as one of its slots, or by a spread, is not read: null.
  function summaryUse(node, slots) {
    for (const a of node.attributes ?? []) {
      if (a.type === 'Attribute' && (a.name.startsWith('--') || (slots.includes(a.name) && a.name !== 'children') || a.name === 'children')) return null;
      if (a.type === 'SpreadAttribute' && slots.length) return null;
    }
    const content = (node.fragment?.nodes ?? []).filter(n => !(n.type === 'Text' && !n.data.trim()) && n.type !== 'Comment');
    const blocks = new Map();
    const add = (name, nodes) => { if (blocks.has(name)) return false; blocks.set(name, nodes); return true; };
    const rest = [];
    for (const n of content) {
      if (n.type === 'SnippetBlock') { if (n.expression.type !== 'Identifier' || !add(n.expression.name === 'default' ? 'children' : n.expression.name, n.body.nodes)) return null; continue; }
      const slotAttr = n.type === 'RegularElement' ? n.attributes.find(a => a.type === 'Attribute' && a.name === 'slot') : null;
      if (slotAttr) { if (!Array.isArray(slotAttr.value) || !slotAttr.value.every(p => p.type === 'Text') || !add(slotAttr.value.map(p => p.data).join(''), [{ ...n, attributes: n.attributes.filter(a => a !== slotAttr) }])) return null; continue; }
      rest.push(n);
    }
    if (rest.length && !add('children', rest)) return null;
    return [...blocks];
  }

  // The contract and the retired attributes on a child's tag, which the shared checker reports (E_SCOPE_CONTRACT,
  // E_CONTRACT_SYNTAX) whether the tag is checked by a summary or not.
  const tagContract = node => node.attributes?.some(a => a.type === 'Attribute' && a.name === 'data-veriss' && Array.isArray(a.value) && a.value.every(p => p.type === 'Text') && declaresNoshift(a.value.map(p => p.data).join(''))) ? 'noshift' : undefined;
  const tagRetired = node => retiredOn((node.attributes ?? []).map(a => a.name));

  function renderNodes(nodes, context) { return product((nodes ?? []).map(n => renderNode(n, context))); }
  function renderNode(node, context) {
    switch (node.type) {
      case 'Text': return [{ html: escapeText(node.data), choices: {} }];
      case 'Comment': return [{ html: '', choices: {} }];
      case 'ExpressionTag': if (node.expression.type === 'Identifier' && defaultProps.has(node.expression.name)) { const name = node.expression.name; return [{ html: escapeText(String(defaultProps.get(name))), choices: { [`${name} given`]: false } }, { html: '…', choices: { [`${name} given`]: true } }]; }
        if (node.expression.type === 'Identifier' && literalProps.has(node.expression.name)) return literalProps.get(node.expression.name).map(value => ({ html: escapeText(String(value)), choices: { [node.expression.name]: value } }));
        assumptions.add('{expression} text is rendered as placeholder text; its size comes from the box contracts'); return [{ html: '…', choices: {} }];
      case 'RegularElement': {
        // items: <min>..<max> in its data-veriss attribute bounds the {#each} that is its whole content (whitespace aside).
        const veriss = node.attributes.find(a => a.type === 'Attribute' && a.name === 'data-veriss' && Array.isArray(a.value) && a.value.every(p => p.type === 'Text'));
        const items = authoredItems(veriss?.value.map(p => p.data).join(''));
        const content = (node.fragment?.nodes ?? []).filter(n => !(n.type === 'Text' && !n.data.trim()) && n.type !== 'Comment');
        if (items && !(content.length === 1 && content[0].type === 'EachBlock')) templateErrors.push(itemsMisplaced(node.name, items, '{#each}', source.slice(0, node.start).split('\n').length));
        const own = attributes(node), inner = voidTags.has(node.name) ? [{ html: '', choices: {} }] : renderNodes(node.fragment.nodes, { ...context, items });
        const out = [];
        for (const a of own) for (const b of inner) {
          const choices = merge(a.choices, b.choices); if (!choices) continue;
          const cls = a.classList.length ? ` class="${escapeAttr(a.classList.join(' '))}"` : '';
          out.push({ html: `<${node.name}${cls}${a.statics}${sourceLines ? ` data-veriss-src-line="${source.slice(0, node.start).split('\n').length}"` : ''}>${voidTags.has(node.name) ? '' : `${b.html}</${node.name}>`}`, choices });
        }
        return out;
      }
      case 'IfBlock': {
        const { key, negate } = condition(source, node.test);
        const yes = renderNodes(node.consequent.nodes, context).map(v => ({ html: v.html, choices: merge(v.choices, choose(key, !negate)) }));
        const no = (node.alternate ? renderNodes(node.alternate.nodes, context) : [{ html: '', choices: {} }]).map(v => ({ html: v.html, choices: merge(v.choices, choose(key, negate)) }));
        return [...yes, ...no].filter(v => v.choices);
      }
      case 'EachBlock': {
        const key = `#each ${source.slice(node.expression.start, node.expression.end)}`;
        // The element around it may bound its count (items: min..max): then every count in the range is checked.
        const { counts, assumption } = listItems(context.items, eachCounts, context.items ? `{#each ${source.slice(node.expression.start, node.expression.end)}}` : '{#each}');
        assumptions.add(assumption);
        const body = renderNodes(node.body.nodes, { ...context, items: undefined });
        return counts.flatMap(count => count === 0
          ? (node.fallback ? renderNodes(node.fallback.nodes, context) : [{ html: '', choices: {} }]).map(v => ({ html: v.html, choices: merge(v.choices, choose(key, 0)) }))
          : body.map(v => ({ html: v.html.repeat(count), choices: merge(v.choices, choose(key, count)) }))).filter(v => v.choices);
      }
      case 'KeyBlock': return renderNodes(node.fragment.nodes, context);
      case 'AwaitBlock': {
        const key = `#await ${source.slice(node.expression.start, node.expression.end)}`;
        return [['pending', node.pending], ['then', node.then], ['catch', node.catch]].filter(([, f]) => f)
          .flatMap(([phase, f]) => renderNodes(f.nodes, context).map(v => ({ html: v.html, choices: merge(v.choices, choose(key, phase)) }))).filter(v => v.choices);
      }
      case 'ConstTag': case 'DebugTag': case 'SnippetBlock': case 'SvelteHead': case 'SvelteWindow': case 'SvelteDocument': case 'SvelteBody': case 'SvelteOptions': return [{ html: '', choices: {} }];
      case 'HtmlTag': unknown('U_SVELTE_HTML', '{@html …} inserts markup that is not known statically'); return [{ html: boundary('html'), choices: {} }];
      case 'RenderTag': {
        // (ADR-0031 stage 5) {@render name()} of a prop: where the caller's snippet of that name goes. A snippet of
        // this component, or one read another way, is not known here.
        let call = node.expression;
        if (call.type === 'ChainExpression') call = call.expression;
        const callee = call?.callee, name = callee?.type === 'Identifier' && snippetProps.has(callee.name) ? snippetProps.get(callee.name)
          : callee?.type === 'MemberExpression' && !callee.computed && callee.object.type === 'Identifier' && callee.object.name === propsObject ? callee.property.name : null;
        if (name) return [{ html: boundary('slot', name, undefined, [], [], lineOf(node)), choices: {} }];
        unknown('U_SVELTE_RENDER', '{@render …} inserts a snippet from the caller; its markup is not known here'); return [{ html: boundary('children'), choices: {} }];
      }
      case 'SlotElement': {
        // <slot /> and <slot name="x" /> without fallback content: where the caller's markup goes.
        const nameAttr = node.attributes.find(a => a.type === 'Attribute' && a.name === 'name');
        const named = !nameAttr || (Array.isArray(nameAttr.value) && nameAttr.value.every(p => p.type === 'Text'));
        const fallback = (node.fragment?.nodes ?? []).some(n => !(n.type === 'Text' && !n.data.trim()) && n.type !== 'Comment');
        if (named && !fallback && node.attributes.every(a => a === nameAttr)) { const name = nameAttr ? nameAttr.value.map(p => p.data).join('') : 'children'; return [{ html: boundary('slot', name === 'default' ? 'children' : name, undefined, [], [], lineOf(node)), choices: {} }]; }
        unknown('U_SVELTE_SLOT', '<slot> content comes from the caller'); return [{ html: boundary('slot'), choices: {} }];
      }
      case 'Component': {
        const use = node.type === 'Component' && Object.hasOwn(summaries, node.name) ? summaryUse(node, summaries[node.name]) : null;
        if (use) {
          const mark = [{ html: boundary('component', node.name, tagContract(node), [], tagRetired(node), lineOf(node)), choices: {} }];
          const parts = use.flatMap(([name, nodes]) => { const id = passedIds++; return [[{ html: `<!--isle-children:${id}${name === 'children' ? '' : ` slot=${name}`}-->`, choices: {} }], renderNodes(nodes, context), [{ html: `<!--/isle-children:${id}-->`, choices: {} }]]; });
          return parts.length ? product([mark, ...parts]) : mark;
        }
      } // falls through
      case 'SvelteComponent': case 'SvelteSelf': unknown('U_SVELTE_COMPONENT', `child component <${node.name}>: its markup is analysed with that component, not here`); return [{ html: boundary('component', node.name, tagContract(node), [], tagRetired(node)), choices: {} }];
      case 'SvelteElement': unknown('U_SVELTE_ELEMENT', '<svelte:element> has a dynamic tag'); return [{ html: '', choices: {} }];
      default: unknown('U_SVELTE_NODE', `unsupported template node ${node.type}`); return [{ html: '', choices: {} }];
    }
  }

  const states = renderNodes(ast.fragment.nodes, {}).filter(v => literalChoicesAgree(v.choices, literalProps)).map(v => ({ html: v.html.trim(), choices: v.choices }));
  return { states, css, unknowns, assumptions: [...assumptions], templateErrors };
}

// Svelte scopes component selectors to the component's own elements; :global(…) opts out. Analysing the component
// alone, both match the same elements, so :global(x) is unwrapped to x.
export const unscopeCSS = css => css.replace(/:global\(([^()]*)\)/g, '$1');

/**
 * Analyse every template state of a Svelte component.
 * @param {string} source the .svelte file
 * @param {object} options veriss options (viewport, boxes, accessibility, selectors, …) plus:
 *   pageCSS — CSS for the page around the component (html, body); page(html) — the document around it;
 *   maxStates, eachCounts — the enumeration bounds.
 */
export function analyzeSvelte(source, { maxStates, eachCounts, sourceLines, file, summaries, store, ...options } = {}) {
  // ADR-0031 stage 5: with the file (and node:fs), the .svelte components it imports are summarized from the leaves and
  // each tag is checked by its child's summary. summaries: false turns it off.
  if (file && summaries === undefined && nodeBuiltin('node:fs')) return analyzeSvelteGraph(source, { maxStates, eachCounts, sourceLines, file, store, ...options });
  const given = summaries && typeof summaries === 'object' ? summaries : {};
  let expanded;
  // A component the Svelte compiler rejects (<p><div></div></p>: element_invalid_closing_tag_autoclosed) does not
  // build: its CompileError is the result, at 1-based line and column, without the docs link Svelte appends.
  try { expanded = expandSvelte(source, { maxStates, eachCounts, sourceLines, summaries: Object.fromEntries(Object.entries(given).map(([tag, summary]) => [tag, (summary.slots ?? []).map(slot => slot.name)])) }); }
  catch (error) {
    if (error?.name !== 'CompileError' || !error.start) throw error;
    return notCompiled([{ code: error.code, message: error.message.replace(/\nhttps:\/\/svelte\.dev\/\S+$/, ''), line: error.start.line, column: error.start.column + 1 }]);
  }
  const { states, css, unknowns, assumptions, templateErrors } = expanded;
  // Svelte scopes every compound of a selector to the component (an ancestor outside it never matches: an unused
  // selector, which the Svelte compiler and W_CSS_SELECTOR_* report); :global(…) reaches past it (E_SCOPE_ESCAPE).
  return analyzeStates({ states, css: unscopeCSS(css), unknowns, assumptions, templateErrors, scope: { mode: 'scoped', ancestors: 'scoped', escapes: scopeEscapes(css, ['global']).map(e => ({ ...e, unscoped: unscopeCSS(e.selector) })), reach: globalCSS(source).reach } }, { ...options, ...(file ? { file } : {}), summaries: given });
}

/**
 * A Svelte preprocessor that removes the @veriss rules from each <style> for a build (browsers ignore them, but
 * Svelte passes an unknown at-rule through unscoped). The analysis reads them from the source.
 * @returns {import('svelte/compiler').PreprocessorGroup}
 */
export const verissPreprocess = () => ({ name: 'veriss', style: ({ content }) => /@veriss\b/i.test(content) ? { code: stripVerissRules(content) } : undefined });

const nodeBuiltin = name => globalThis.process?.getBuiltinModule?.(name);
// The rules of a component's <style> that reach past it (ADR-0031 stage 5), unscoped: reach, every rule with a
// :global(…) (the component's elements and those it renders, the children passed among them, and the page's); page, the
// rules whose every selector is :global(…) alone, which style any element of the page.
export function globalCSS(source) {
  let ast;
  try { ast = parse(source, { modern: true }); } catch { return { reach: '', page: '' }; }
  if (!ast.css) return { reach: '', page: '' };
  const reach = [], page = [];
  const walk = (nodes, wrap) => {
    for (const n of nodes ?? []) {
      if (n.type === 'Atrule' && n.block) { const at = `@${n.name} ${n.prelude}`.trim(); walk(n.block.children, text => wrap(`${at} { ${text} }`)); continue; }
      if (n.type !== 'Rule') continue;
      const prelude = source.slice(n.prelude.start, n.prelude.end), block = source.slice(n.block.start, n.block.end);
      if (!prelude.includes(':global')) continue;
      reach.push(wrap(unscopeCSS(`${prelude} ${block}`)));
      const whole = prelude.split(',').map(p => p.trim()).filter(p => /^:global\([^()]*\)$/.test(p));
      if (whole.length) page.push(wrap(unscopeCSS(`${whole.join(', ')} ${block}`)));
    }
  };
  walk(ast.css.children, text => text);
  return { reach: reach.join('\n'), page: page.join('\n') };
}

// The graph of .svelte components (ADR-0031 stage 5): each component's tags and the relative .svelte import each is.
// The rules of the graph's components that style any element of the page (:global(…) alone) are the page's CSS.
function analyzeSvelteGraph(source, { file, store, ...options }) {
  const fs = nodeBuiltin('node:fs'), path = nodeBuiltin('node:path');
  // With a store (ADR-0032), the files are its inputs and the file checked is the source given; without one, each file is
  // read once for this check.
  if (store) store.set(file, source);
  const sources = new Map([[file, source]]);
  const read = store ? f => store.read(f) : f => { if (!sources.has(f)) { let text = null; try { text = fs.readFileSync(f, 'utf8'); } catch { /* not read */ } sources.set(f, text); } return sources.get(f); };
  const asts = new Map();
  const astOf = f => { if (!asts.has(f)) { let a = null; try { a = parse(read(f) ?? '', { modern: true }); } catch { /* not parsed */ } asts.set(f, a); } return asts.get(f); };
  const tagsOf = n => { const out = []; const walk = x => { if (!x || typeof x !== 'object') return; if (Array.isArray(x)) { x.forEach(walk); return; } if (x.type === 'Component') out.push(x.name); for (const [k, v] of Object.entries(x)) if (k !== 'parent' && v && typeof v === 'object') walk(v); }; walk(n); return out; };
  const nodeOf = f => {
    const a = astOf(f);
    if (!a) return { tags: new Map(), error: { code: 'U_SUMMARY_MODULE', box: 'component', message: `${path.basename(f)} is not read or does not parse` } };
    const imports = new Map();
    for (const st of a.instance?.content.body ?? []) if (st.type === 'ImportDeclaration' && /^\.\.?\/.*\.svelte$/.test(st.source.value)) { const d = st.specifiers.find(x => x.type === 'ImportDefaultSpecifier'); if (d) imports.set(d.local.name, path.resolve(path.dirname(f), st.source.value)); }
    const tags = new Map();
    for (const tag of tagsOf(a.fragment)) { const target = imports.get(tag); tags.set(tag, target && read(target) !== null ? { file: target, name: 'default' } : null); }
    return { tags, source: read(f) };
  };
  const globals = [], seen = new Set();
  const walk = f => { if (seen.has(f)) return; seen.add(f); if (f !== file && read(f)) globals.push(globalCSS(read(f)).page); for (const t of nodeOf(f).tags.values()) if (t) walk(t.file); };
  walk(file);
  const pageCSS = [options.pageCSS ?? '', ...globals].filter(Boolean).join('\n');
  const shared = { ...options, pageCSS };
  const graph = summarizeGraph({ entry: { file, name: 'default' }, nodeOf, options: shared, label: f => path.relative(path.dirname(file), f), store,
    analyze: (f, _name, more) => analyzeSvelte(read(f), { ...shared, ...more, file: f }) });
  const given = Object.fromEntries([...graph.tags.get(graph.entry)].filter(([, child]) => graph.summaries.has(child)).map(([tag, child]) => [tag, graph.summaries.get(child)]));
  return analyzeSvelte(source, { ...shared, file, summaries: given });
}
