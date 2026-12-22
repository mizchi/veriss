// The value dialect of veriss-tsrx: a .tsrx component read by the language's own meaning, where an expression is a
// JavaScript value (an @for item is the item, its index a number), not through one target's compiled output. Targets
// that keep that meaning (the React target, isle) render what this expands; the Solid target does not (@for with a
// key hands its children Solid 2.0 accessors), which is what the solid dialect is for.
//
// The component's states come from its props: a boolean or a union of literals is enumerated, an array is checked at
// eachCounts items (0, 1, 2), and anything else is a value not known here. A condition on a known value takes its
// branch; a condition on an unknown one is a choice of the state, keyed by its text (veriss-react's rule), so two
// places that test the same thing agree. In @for each item is expanded with its own index (0, 1, …), the item itself
// being an unknown value whose fields are placeholders: what an item's field decides is taken alike for every item.
//
// The scope classes of a <style> are not derived here: the element ↦ classes map comes from the compiled output of
// the TSRX compiler (its scope pre-pass), mapped back to the .tsrx through the source map.
import { parse } from '@babel/parser';
import { merge, choose, conditionKey, boundary, declaresNoshift, retiredOn } from 'veriss-adapter-core';
import { retiredMessage } from 'veriss';

// The contract and the retired attributes written on a child's tag, which the boundary carries for the shared checker
// (E_SCOPE_CONTRACT: noshift there declares the child's elements; E_CONTRACT_SYNTAX: an attribute no longer read).
const stringOf = value => typeof value?.value === 'string' && (value.type === 'Literal' || value.type === 'StringLiteral') ? value.value : value?.type === 'JSXExpressionContainer' ? stringOf(value.expression) : undefined;
const tagContract = node => node.openingElement.attributes.some(a => a.type === 'JSXAttribute' && a.name?.name === 'data-veriss' && declaresNoshift(stringOf(a.value))) ? 'noshift' : undefined;
const tagRetired = node => retiredOn(node.openingElement.attributes.map(a => a.name?.name));

const escapeText = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeAttr = s => escapeText(s).replace(/"/g, '&quot;');
const voidTags = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
// HTML attributes React writes present and empty when true, absent when false
const booleanAttrs = new Set(['allowfullscreen', 'async', 'autofocus', 'autoplay', 'checked', 'controls', 'default', 'defer', 'disabled', 'formnovalidate', 'hidden', 'inert', 'loop', 'multiple', 'muted', 'novalidate', 'open', 'playsinline', 'readonly', 'required', 'reversed', 'selected']);
const attrName = name => ({ className: 'class', htmlFor: 'for', tabIndex: 'tabindex', readOnly: 'readonly', autoFocus: 'autofocus', maxLength: 'maxlength', colSpan: 'colspan', rowSpan: 'rowspan' })[name] ?? name;
const placeholderText = '{expression} text is placeholder text; its size comes from the box contracts';

// Values: a known JavaScript value, an unknown one (named by its source text), an object of values (props), a function.
const known = v => ({ known: true, v });
const unknownValue = text => ({ unknown: true, text });
const isKnown = x => x?.known === true;

// The nodes under a node, position data skipped; a function's body is left out when skipFunctions.
const nodesOf = function* (node, skipFunctions) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) { for (const n of node) yield* nodesOf(n, skipFunctions); return; }
  if (typeof node.type !== 'string') return;
  yield node;
  if (skipFunctions && /Function/.test(node.type)) return;
  for (const [k, v] of Object.entries(node)) if (k !== 'loc' && k !== 'metadata') yield* nodesOf(v, skipFunctions);
};
// Whether evaluating a node may change a value: a call (of a function that may write what it closes over), an
// assignment, ++ / --, delete. A function written there is not called by being written.
const effects = new Set(['CallExpression', 'NewExpression', 'AssignmentExpression', 'UpdateExpression', 'TaggedTemplateExpression', 'AwaitExpression', 'YieldExpression']);
const effectful = node => [...nodesOf(node, true)].some(n => effects.has(n.type) || (n.type === 'UnaryExpression' && n.operator === 'delete'));

// The tsrx-<hash> classes the compiler puts on each element, by the element's position in the .tsrx source.
export function scopeClasses(compiled) {
  const out = new Map();
  const ast = parse(compiled.code, { sourceType: 'module', plugins: ['jsx', 'typescript'] });
  for (const n of nodesOf(ast.program)) {
    if (n.type !== 'JSXOpeningElement') continue;
    const attr = n.attributes.find(a => a.type === 'JSXAttribute' && ['class', 'className'].includes(a.name?.name));
    const classes = attr ? [...new Set(compiled.code.slice(attr.start, attr.end).match(/\btsrx-[0-9a-z]+\b/g) ?? [])] : [];
    if (!classes.length) continue;
    const at = compiled.lineMap(n.loc.start);
    out.set(`${at.line}:${at.column}`, classes);
  }
  return out;
}

// The props' domains from the component's first parameter and its type: what each name may be.
// the length of an optional list prop that is not given
const absent = 'absent';

function propDomains(param, eachCounts) {
  if (!param) return { bind: () => new Map(), domains: [] };
  const annotation = param.typeAnnotation?.typeAnnotation;
  const members = new Map();
  if (annotation?.type === 'TSTypeLiteral') for (const m of annotation.members) {
    if (m.type === 'TSPropertySignature' && m.key?.type === 'Identifier') members.set(m.key.name, { type: m.typeAnnotation?.typeAnnotation, optional: Boolean(m.optional) });
  }
  const literalOf = t => t.type === 'TSLiteralType' && t.literal.type === 'Literal' ? [t.literal.value]
    : t.type === 'TSBooleanKeyword' ? [true, false] : t.type === 'TSUndefinedKeyword' ? [undefined] : t.type === 'TSNullKeyword' ? [null] : null;
  const isArray = t => t && (t.type === 'TSArrayType' || (t.type === 'TSTypeOperator' && t.operator === 'readonly' && t.typeAnnotation?.type === 'TSArrayType')
    || (t.type === 'TSTypeReference' && ['Array', 'ReadonlyArray'].includes(t.typeName?.name)));
  const domains = [];
  for (const [name, { type, optional }] of members) {
    // an optional list may also be left out, which can choose other markup than an empty one
    if (isArray(type)) { domains.push({ name, list: true, values: optional ? [...eachCounts, absent] : eachCounts }); continue; }
    const parts = type?.type === 'TSUnionType' ? type.types.map(literalOf) : [type && literalOf(type)];
    if (parts.every(Boolean)) domains.push({ name, values: [...new Set([...parts.flat(), ...(optional ? [undefined] : [])])] });
  }
  // A state's props as values: enumerated ones known, a list known by its length (its items unknown), others unknown.
  const valuesOf = assignment => Object.fromEntries([...members.keys()].map(name => {
    const d = domains.find(x => x.name === name);
    if (!d) return [name, unknownValue(name)];
    if (d.list && assignment[`#for ${name}`] === absent) return [name, known(undefined)];
    if (d.list) return [name, known(Array.from({ length: assignment[`#for ${name}`] }, (_, i) => unknownValue(`${name}[${i}]`)))];
    return [name, known(assignment[name])];
  }));
  const bind = assignment => {
    const props = valuesOf(assignment), scope = new Map();
    if (param.type === 'Identifier') scope.set(param.name, { object: props });
    else if (param.type === 'ObjectPattern') for (const p of param.properties) {
      if (p.type !== 'Property' || p.key.type !== 'Identifier') continue;
      const local = p.value.type === 'AssignmentPattern' ? p.value.left : p.value;
      let value = props[p.key.name] ?? unknownValue(p.key.name);
      // a default replaces undefined
      if (p.value.type === 'AssignmentPattern' && isKnown(value) && value.v === undefined) value = literal(p.value.right) ?? unknownValue(local.name);
      if (local.type === 'Identifier') scope.set(local.name, value);
    }
    return scope;
  };
  return { bind, domains };
}

function literal(node) {
  if (node?.type === 'Literal') return known(node.value);
  return null;
}

/**
 * Expand a component's states in the value dialect.
 * @param {object} ast the .tsrx module (@tsrx/core's parseModule)
 * @param {object} fn the component's function node
 */
// summaries: the names of child components checked by their summaries (ADR-0031): each use is a boundary at its tag's
// line, not expanded and not Unknown here (veriss-adapter-core checks the summary), unless it is given children.
export function expandValues(ast, fn, { source, scope: scoped = new Map(), eachCounts = [0, 1, 2], maxStates = 64, sourceLines = false, maxDepth = 8, summaries = [] } = {}) {
  const locals = localComponents(ast);
  // the summarized children used, and which of them are defined in the module (so they can be expanded instead)
  const summarizedUsed = new Set();
  // ids of the children passed to a summarized child (<!--isle-children:ID-->)
  let passedIds = 0;
  // the components rendered: the one checked and those expanded in it (whose <style> blocks the check reads)
  const used = new Set();
  const unknowns = [], assumptions = new Set(), templateErrors = new Map();
  // set when a list of variants was cut at maxStates: what was cut is not checked
  let limited = false;
  const capped = list => { if (list.length > maxStates) { limited = true; list.length = maxStates; } return list; };
  // names bound with let or var: a call may reassign them
  const reassignable = new Set();
  const unknown = (code, message) => { if (!unknowns.some(u => u.message === message)) unknowns.push({ code, message }); };
  const text = node => source.slice(node.start, node.end);
  const at = node => `line ${node.loc?.start.line}`;
  // Where a choice is named. A component used in this one is expanded in place: what it tests on a value not known is
  // a choice of that use (prefix: its call site, and the @for row it is in), and a value its caller passed in keeps
  // the name it has in the caller (src), so the caller and the child agree on it.
  let prefix = '', row = '';
  const stack = [];
  const srcOf = (node, env) => { const v = evaluate(node, env); return v?.unknown && v.src ? v.src : prefix + text(node); };
  const choice = (node, v, env) => {
    let negate = false;
    while (node.type === 'UnaryExpression' && node.operator === '!') { negate = !negate; node = node.argument; }
    const c = conditionKey(srcOf(node, env));
    return choose(c.key, negate !== c.negate ? !v : v);
  };
  const empty = [{ html: '', choices: {} }];
  // a list of variants of each part, joined in order: every combination whose choices agree
  // (stopped at maxStates while it is made, not cut after the whole product is built)
  const join = lists => lists.reduce((acc, list) => {
    const out = [];
    for (const a of acc) for (const b of list) {
      const c = merge(a.choices, b.choices);
      if (!c) continue;
      if (out.length === maxStates) { limited = true; return out; }
      out.push({ html: a.html + b.html, choices: c });
    }
    return out;
  }, empty);
  const within = (list, choices) => list.map(v => { const c = merge(v.choices, choices); return c && { ...v, choices: c }; }).filter(Boolean);
  // A JavaScript value, as far as it is known.
  function evaluate(node, env) {
    switch (node?.type) {
      case 'Literal': return node.regex ? unknownValue(text(node)) : known(node.value);
      case 'TemplateLiteral': {
        const parts = node.expressions.map(e => evaluate(e, env));
        return parts.every(isKnown) ? known(node.quasis.map((q, i) => q.value.cooked + (i < parts.length ? String(parts[i].v) : '')).join('')) : unknownValue(text(node));
      }
      case 'Identifier':
        if (env.has(node.name)) return env.get(node.name);
        return node.name === 'undefined' ? known(undefined) : unknownValue(node.name);
      case 'MemberExpression': {
        const object = evaluate(node.object, env);
        const key = node.computed ? evaluate(node.property, env) : known(node.property.name);
        // a child's props: what the caller did not pass is undefined
        if (object.object && isKnown(key)) return object.object[key.v] ?? (object.closed ? known(undefined) : unknownValue(text(node)));
        if (isKnown(object) && isKnown(key) && object.v !== null && object.v !== undefined) {
          const v = object.v[key.v];
          return v && typeof v === 'object' && (v.known || v.unknown) ? v : known(v);
        }
        return unknownValue(text(node));
      }
      case 'UnaryExpression': {
        const a = evaluate(node.argument, env);
        if (!isKnown(a)) return unknownValue(text(node));
        const ops = { '!': x => !x, '-': x => -x, '+': x => +x, '~': x => ~x, typeof: x => typeof x, void: () => undefined };
        // delete, or an operator not listed: not computed here
        return Object.hasOwn(ops, node.operator) ? known(ops[node.operator](a.v)) : unknownValue(text(node));
      }
      case 'BinaryExpression': {
        const a = evaluate(node.left, env), b = evaluate(node.right, env);
        if (!isKnown(a) || !isKnown(b)) return unknownValue(text(node));
        const ops = { '===': (x, y) => x === y, '!==': (x, y) => x !== y, '==': (x, y) => x == y, '!=': (x, y) => x != y, '<': (x, y) => x < y, '>': (x, y) => x > y, '<=': (x, y) => x <= y, '>=': (x, y) => x >= y, '+': (x, y) => x + y, '-': (x, y) => x - y, '*': (x, y) => x * y, '/': (x, y) => x / y, '%': (x, y) => x % y };
        return ops[node.operator] ? known(ops[node.operator](a.v, b.v)) : unknownValue(text(node));
      }
      case 'LogicalExpression': {
        const a = evaluate(node.left, env);
        if (!isKnown(a)) return unknownValue(text(node));
        if (node.operator === '&&') return a.v ? evaluate(node.right, env) : a;
        if (node.operator === '||') return a.v ? a : evaluate(node.right, env);
        if (node.operator === '??') return a.v === null || a.v === undefined ? evaluate(node.right, env) : a;
        return unknownValue(text(node));
      }
      case 'ConditionalExpression': {
        const t = evaluate(node.test, env);
        return isKnown(t) ? evaluate(t.v ? node.consequent : node.alternate, env) : unknownValue(text(node));
      }
      case 'ArrayExpression': {
        const items = node.elements.map(e => e && e.type !== 'SpreadElement' ? evaluate(e, env) : null);
        return items.every(Boolean) ? known(items) : unknownValue(text(node));
      }
      case 'ArrowFunctionExpression': case 'FunctionExpression': return { fn: true };
      case 'TSAsExpression': case 'TSNonNullExpression': case 'TSSatisfiesExpression': return evaluate(node.expression, env);
      default: return unknownValue(text(node));
    }
  }
  // The variants of a value: a known one is itself; an unknown condition (a ternary on it) is each branch on its choice.
  function variants(node, env) {
    if (node.type === 'ConditionalExpression') {
      const t = evaluate(node.test, env);
      if (isKnown(t)) return variants(t.v ? node.consequent : node.alternate, env);
      return [...within(variants(node.consequent, env), choice(node.test, true, env)), ...within(variants(node.alternate, env), choice(node.test, false, env))];
    }
    const value = evaluate(node, env);
    return [{ value: value.unknown && !value.src ? { ...value, src: prefix + text(node) } : value, choices: {} }];
  }
  // what a condition makes of a branch: its own value when known, else a choice of the state
  function branch(test, env, yes, no) {
    const t = evaluate(test, env);
    if (isKnown(t)) return t.v ? yes() : no();
    return [...within(yes(), choice(test, true, env)), ...within(no(), choice(test, false, env))];
  }

  // What may have changed after something with an effect ran: a let or var binding may be reassigned, and an array or
  // an object (a prop's list included) may be written into. A const primitive stays what it was.
  function invalidate(scope) {
    const mutable = v => isKnown(v) && v.v !== null && typeof v.v === 'object';
    for (const [name, v] of scope) {
      if (reassignable.has(name) || mutable(v)) scope.set(name, unknownValue(name));
      else if (v?.object) scope.set(name, { object: Object.fromEntries(Object.entries(v.object).map(([k, f]) => [k, mutable(f) ? unknownValue(`${name}.${k}`) : f])) });
    }
    return scope;
  }

  // Setup statements: const and let bind values; a function declaration is a handler; anything else may change what
  // the markup reads, so it is not modeled. An initializer with an effect (const n = xs.push(x)) leaves what it may
  // change not known, from before it is evaluated on.
  function bindStatements(statements, env) {
    const scope = new Map(env);
    for (const st of statements) {
      if (st.type === 'VariableDeclaration') {
        for (const d of st.declarations) {
          if (st.kind !== 'const') for (const n of nodesOf(d.id)) if (n.type === 'Identifier') reassignable.add(n.name);
          if (d.init && effectful(d.init)) invalidate(scope);
          if (d.id.type === 'Identifier') scope.set(d.id.name, d.init ? evaluate(d.init, scope) : known(undefined));
          else for (const n of nodesOf(d.id)) if (n.type === 'Identifier') scope.set(n.name, unknownValue(n.name));
        }
      } else if (st.type === 'FunctionDeclaration') { if (st.id) scope.set(st.id.name, { fn: true }); }
      else if (st.type === 'EmptyStatement') continue;
      else {
        unknown('U_TSRX_STATEMENT', `${at(st)}: the statement \`${text(st).split('\n')[0]}\` may change what the markup reads; it is not modeled`);
        if (effectful(st)) invalidate(scope);
      }
    }
    return scope;
  }

  // A block of a control-flow branch: its statements, then its output nodes.
  function block(node, env) {
    if (!node) return empty;
    const body = node.type === 'BlockStatement' ? node.body : [node];
    const statements = body.filter(n => !isOutput(n)), outputs = body.filter(isOutput);
    const scope = bindStatements(statements, env);
    return join(outputs.map(n => child(n, scope)));
  }
  const isOutput = n => /^JSX/.test(n.type) || n.type === 'IfStatement' || (n.type === 'ExpressionStatement' && /^JSX/.test(n.expression?.type));

  // A child of an element or a block.
  function child(node, env) {
    switch (node.type) {
      case 'ExpressionStatement': return child(node.expression, env);
      case 'JSXText': { const t = jsxText(node.value); return t ? [{ html: escapeText(t), choices: {} }] : empty; }
      case 'JSXElement': return element(node, env);
      case 'JSXFragment': return join(node.children.map(c => child(c, env)));
      case 'JSXStyleElement': return empty;
      case 'JSXExpressionContainer': return expression(node.expression, env);
      case 'JSXIfExpression': case 'IfStatement': return branch(node.test, env, () => block(node.consequent, env), () => node.alternate ? (node.alternate.type === 'IfStatement' || node.alternate.type === 'JSXIfExpression' ? child(node.alternate, env) : block(node.alternate, env)) : empty);
      case 'JSXSwitchExpression': return switchCases(node, env);
      case 'JSXForExpression': return forOf(node, env);
      case 'JSXTryExpression': {
        // the body, the pending block while it waits, the catch block after an error: each a state of its own
        const where = `${prefix}@try at ${node.loc?.start.line}:${node.loc?.start.column + 1}`;
        const out = within(block(node.block, env), { [`#pending ${where}`]: false, [`#error ${where}`]: false });
        if (node.pending) out.push(...within(block(node.pending, env), { [`#pending ${where}`]: true, [`#error ${where}`]: false }));
        if (node.handler) {
          const scope = new Map(env);
          for (const n of node.handler.param ? nodesOf(node.handler.param) : []) if (n.type === 'Identifier') scope.set(n.name, unknownValue(n.name));
          out.push(...within(block(node.handler.body, scope), { [`#pending ${where}`]: false, [`#error ${where}`]: true }));
        }
        return out;
      }
      default:
        unknown('U_TSRX_EXPRESSION', `${at(node)}: ${node.type} in the markup is not modeled`);
        return empty;
    }
  }

  // @switch: each @case in order, under the condition that none before it held; when none holds, @default (wherever
  // it is written) or, without one, nothing.
  function switchCases(node, env) {
    const d = evaluate(node.discriminant, env);
    const body = c => join(c.consequent.map(n => n.type === 'BlockStatement' ? block(n, env) : child(n, env)));
    const out = [];
    let before = {};
    for (const c of node.cases) {
      if (!c.test) continue;
      const t = evaluate(c.test, env);
      if (isKnown(d) && isKnown(t)) {
        if (d.v === t.v) return capped([...out, ...within(body(c), before)]);
        continue;
      }
      const key = conditionKey(`${srcOf(node.discriminant, env)} === ${text(c.test)}`).key;
      const holds = merge(before, choose(key, true));
      if (holds) out.push(...within(body(c), holds));
      before = merge(before, choose(key, false));
      if (!before) return capped(out);
    }
    const fallback = node.cases.find(c => !c.test);
    return capped([...out, ...within(fallback ? body(fallback) : empty, before)]);
  }

  function forOf(node, env) {
    const list = evaluate(node.right, env);
    const pattern = node.left.type === 'VariableDeclaration' ? node.left.declarations[0].id : node.left;
    const names = [...nodesOf(pattern)].filter(n => n.type === 'Identifier').map(n => n.name);
    const items = n => Array.from({ length: n }, (_, i) => i);
    const listKey = `#for ${srcOf(node.right, env)}`;
    const counts = isKnown(list) && Array.isArray(list.v) ? [list.v.length] : eachCounts;
    if (!(isKnown(list) && Array.isArray(list.v))) {
      if (isKnown(list)) { unknown('U_TSRX_EXPRESSION', `${at(node)}: @for over ${text(node.right)}, which is not an array`); return empty; }
      assumptions.add(`@for (… of ${text(node.right)}) is checked at ${eachCounts.join(', ')} items`);
    }
    if (node.body && [...nodesOf(node.body)].some(n => n.type === 'Identifier' && names.includes(n.name))) assumptions.add(`@for (… of ${text(node.right)}): what an item's fields decide is taken alike for every item`);
    return capped(counts.flatMap(n => {
      const fixed = isKnown(list) && Array.isArray(list.v) ? {} : { [listKey]: n };
      if (!n) return within(node.empty ? block(node.empty, env) : empty, fixed);
      // each item with its own index; the item an unknown value (its fields placeholders), the same for every item
      const rows = items(n).map(i => {
        const scope = new Map(env);
        // an item of an array known here is its own value
        const value = pattern.type === 'Identifier' && isKnown(list) && isKnown(list.v[i]) ? list.v[i] : null;
        for (const name of names) scope.set(name, value ?? unknownValue(name));
        if (node.index) scope.set(node.index.name, known(i));
        const outer = row;
        row = `${outer}[${i}]`;
        try { return block(node.body, scope); } finally { row = outer; }
      });
      return within(join(rows), fixed);
    }));
  }

  function expression(node, env) {
    if (!node || node.type === 'JSXEmptyExpression') return empty;
    if (node.type === 'JSXElement' || node.type === 'JSXFragment') return child(node, env);
    if (node.type === 'ConditionalExpression') return branch(node.test, env, () => expression(node.consequent, env), () => expression(node.alternate, env));
    if (node.type === 'LogicalExpression' && node.operator === '&&') {
      const l = evaluate(node.left, env);
      if (isKnown(l)) return l.v ? expression(node.right, env) : textOf(l, node);
      return [...within(expression(node.right, env), choice(node.left, true, env)), ...within(empty, choice(node.left, false, env))];
    }
    // {children} (ADR-0031 stage 3): where the caller's markup goes, a slot with no size of its own, not text. (A child
    // given children is never expanded here, so children is never the caller's markup.)
    const named = node.type === 'Identifier' ? node.name : node.type === 'MemberExpression' && !node.computed ? node.property.name : null;
    if (named === 'children') {
      const value = evaluate(node, env);
      if (!isKnown(value) && !value.fn && !value.object) return [{ html: boundary('slot', 'children', undefined, [], [], node.loc?.start.line), choices: {} }];
    }
    return textOf(evaluate(node, env), node);
  }
  function textOf(value, node) {
    if (isKnown(value)) {
      if (value.v === null || value.v === undefined || typeof value.v === 'boolean') return empty;
      if (typeof value.v === 'string' || typeof value.v === 'number') return [{ html: escapeText(String(value.v)), choices: {} }];
      unknown('U_TSRX_EXPRESSION', `${at(node)}: {${text(node)}} renders a value that is not text`);
      return empty;
    }
    if (value.fn || value.object) { unknown('U_TSRX_EXPRESSION', `${at(node)}: {${text(node)}} is not text`); return empty; }
    assumptions.add(placeholderText);
    return [{ html: `…${boundary('children')}`, choices: {} }];
  }

  function element(node, env) {
    const name = node.openingElement.name;
    const tag = name.type === 'JSXIdentifier' ? name.name : text(name);
    if (/^[A-Z]/.test(tag) || tag.includes('.')) return component(node, env, tag);
    const own = scoped.get(`${node.loc.start.line}:${node.loc.start.column}`) ?? [];
    let classLists = [{ classes: [], choices: {} }], classWritten = false;
    const attrLists = [], bound = [];
    for (const a of node.openingElement.attributes) {
      if (a.type !== 'JSXAttribute') { unknown('U_TSRX_SPREAD', `${at(a)}: <${tag} {...}>: the attributes a spread gives are not known here`); continue; }
      const key = a.name.type === 'JSXIdentifier' ? a.name.name : text(a.name);
      if (key === 'key' || key === 'ref' || /^on[A-Z]/.test(key)) continue;
      const value = a.value;
      if (key === 'class' || key === 'className') {
        classWritten = true;
        const lists = value === null ? [] : value.type === 'Literal' ? [{ value: known(value.value), choices: {} }] : variants(value.expression, env);
        if (lists.some(l => !isKnown(l.value) || (typeof l.value.v !== 'string' && l.value.v != null && l.value.v !== false))) {
          unknown('U_TSRX_DYNAMIC_CLASS', `${at(a)}: <${tag} class={${text(value.expression ?? value)}}>: its classes are not known here`);
          continue;
        }
        classLists = lists.map(l => ({ classes: typeof l.value.v === 'string' ? l.value.v.split(/\s+/).filter(Boolean) : [], choices: l.choices }));
        continue;
      }
      if (value === null) { attrLists.push([{ html: ` ${attrName(key)}`, choices: {} }]); continue; }
      if (value.type === 'Literal') { attrLists.push([{ html: ` ${attrName(key)}="${escapeAttr(String(value.value))}"`, choices: {} }]); continue; }
      if (key === 'style') { unknown('U_TSRX_STYLE', `${at(a)}: <${tag} style={…}>: an expression style is not modeled; write it as a string or in a <style>`); continue; }
      const options = variants(value.expression, env).map(({ value: v, choices }) => {
        const n = attrName(key);
        if (!isKnown(v)) {
          // a condition (a comparison, a negation) is true or false; a boolean attribute given a value, present or not
          const test = value.expression;
          const booleanValued = (test.type === 'BinaryExpression' && ['===', '!==', '==', '!=', '<', '>', '<=', '>='].includes(test.operator)) || (test.type === 'UnaryExpression' && test.operator === '!');
          if (booleanValued || booleanAttrs.has(n.toLowerCase())) return [true, false].map(b => ({ html: render(n, b), choices: merge(choices, choice(test, b, env)) })).filter(o => o.choices);
          assumptions.add(`dynamic attribute ${n} on <${tag}> is rendered with a non-empty placeholder value`);
          bound.push(n);
          return [{ html: ` ${n}="dynamic"`, choices }];
        }
        if (v.fn) return [{ html: '', choices }];
        return [{ html: render(n, v.v), choices }];
      }).flat();
      attrLists.push(options);
    }
    // React's attribute values: a boolean attribute present when true; aria-/data- write "true" / "false"; another
    // attribute given a boolean is left out; null and undefined leave any attribute out.
    function render(n, v) {
      if (v === null || v === undefined) return '';
      if (booleanAttrs.has(n.toLowerCase())) return v ? ` ${n}` : '';
      if (typeof v === 'boolean') return /^(?:aria|data)-/.test(n) ? ` ${n}="${v}"` : '';
      if (typeof v === 'string' || typeof v === 'number') return ` ${n}="${escapeAttr(String(v))}"`;
      unknown('U_TSRX_EXPRESSION', `<${tag} ${n}>: its value is not an attribute value`);
      return '';
    }
    const opens = [];
    for (const c of classLists) for (const attrs of join(attrLists)) {
      const choices = merge(c.choices, attrs.choices);
      if (!choices) continue;
      if (opens.length === maxStates) { limited = true; break; }
      const list = [...c.classes, ...own];
      opens.push({ html: `<${tag}${list.length || classWritten ? ` class="${escapeAttr(list.join(' '))}"` : ''}${attrs.html}${bound.length ? ` data-veriss-dynamic="${bound.join(' ')}"` : ''}${sourceLines ? ` data-veriss-src-line="${node.loc.start.line}"` : ''}>`, choices });
    }
    if (voidTags.has(tag)) return opens;
    const inner = join(node.children.map(c => child(c, env)));
    return join([opens, inner, [{ html: `</${tag}>`, choices: {} }]]);
  }

  // A component used in this one. One defined in the module is expanded in place: its props are the values the caller
  // passes (each variant of each), bound to its parameter as JavaScript does, and its setup and markup are read as
  // this component's are. One imported (or a member, <UI.Card>), one given children or reading them, a recursive one
  // and one nested deeper than maxDepth are not: their markup is analysed with that component, not here.
  function component(node, env, tag) {
    const notHere = why => {
      unknown('U_TSRX_CHILD_COMPONENT', `${at(node)}: <${tag}>${why}: its markup is analysed with that component, not here`);
      return [{ html: boundary('component', tag, tagContract(node), [], tagRetired(node)), choices: {} }];
    };
    const fn = locals.get(tag);
    // A child with a summary is its tag; the children passed (ADR-0031 stage 3) follow it between markers, rendered
    // here in this component's states, and are checked at the width of the child's slot. (Children given as an
    // attribute are not read: the child is expanded or Unknown as before.)
    const attributeChildren = node.openingElement.attributes.some(a => a.type !== 'JSXAttribute' || a.name.name === 'children');
    if (summaries.includes(tag) && !attributeChildren) {
      summarizedUsed.add(tag);
      const mark = [{ html: boundary('component', tag, tagContract(node), [], tagRetired(node), node.loc?.start.line), choices: {} }];
      if (!node.children.some(c => c.type !== 'JSXText' || c.value.trim())) return mark;
      const id = passedIds++;
      return join([mark, [{ html: `<!--isle-children:${id}-->`, choices: {} }], join(node.children.map(c => child(c, env))), [{ html: `<!--/isle-children:${id}-->`, choices: {} }]]);
    }
    if (!fn) return notHere(tag.includes('.') ? '' : ' is not defined in this module');
    if (stack.includes(tag)) return notHere(' uses itself');
    if (stack.length >= maxDepth) return notHere(` is nested more than ${maxDepth} deep`);
    const passed = node.children.some(c => c.type !== 'JSXText' || c.value.trim());
    if (passed || readsChildren(fn)) return notHere(' passes children');
    const parts = [];
    for (const a of node.openingElement.attributes) {
      if (a.type !== 'JSXAttribute') return notHere(' takes a spread');
      const name = a.name.type === 'JSXIdentifier' ? a.name.name : text(a.name);
      if (name === 'children') return notHere(' passes children');
      if (name === 'key' || name === 'ref') continue;
      const value = a.value;
      const options = value === null ? [{ value: known(true), choices: {} }]
        : value.type === 'Literal' ? [{ value: known(value.value), choices: {} }]
        : value.type === 'JSXExpressionContainer' ? variants(value.expression, env)
        : [{ value: unknownValue(text(value)), choices: {} }];
      parts.push(options.map(o => ({ html: '', choices: o.choices, props: { [name]: o.value } })));
    }
    // (Expanded, the tag leaves no boundary to carry what is written on it: the same errors are the template's.)
    const line = node.loc?.start.line, tagError = (code, message) => templateErrors.set(`${code}\u0000${tag}\u0000${line}\u0000${message}`, { code, message, ...(line ? { line } : {}) });
    if (tagContract(node)) tagError('E_SCOPE_CONTRACT', `noshift on <${tag}> declares a contract on another component's element: declare it inside ${tag} (its own states), or wrap <${tag}> in an element of this component and mark that`);
    for (const attribute of tagRetired(node)) tagError('E_CONTRACT_SYNTAX', `<${tag}>: ${retiredMessage(attribute)}`);
    // each combination of the props' variants whose choices agree (join keeps html; the props ride along)
    let combos = [{ props: {}, choices: {} }];
    for (const part of parts) {
      const next = [];
      for (const a of combos) for (const b of part) {
        const c = merge(a.choices, b.choices);
        if (!c) continue;
        if (next.length === maxStates) { limited = true; break; }
        next.push({ props: { ...a.props, ...b.props }, choices: c });
      }
      combos = next;
    }
    const outer = { prefix, row };
    prefix = `${prefix}${tag}@${node.loc.start.line}:${node.loc.start.column + 1}${row}/`;
    row = '';
    stack.push(tag);
    used.add(fn);
    try {
      return capped(combos.flatMap(({ props, choices }) => within(render(fn, bindParam(fn.params[0], props)), choices)));
    } finally { stack.pop(); ({ prefix, row } = outer); }
  }
  // A child's parameter bound to the props its caller passes.
  function bindParam(param, props) {
    const scope = new Map();
    if (!param) return scope;
    if (param.type === 'Identifier') { scope.set(param.name, { object: props, closed: true }); return scope; }
    if (param.type !== 'ObjectPattern') { for (const n of nodesOf(param)) if (n.type === 'Identifier') scope.set(n.name, unknownValue(n.name)); return scope; }
    for (const p of param.properties) {
      const local = p.type === 'Property' ? (p.value.type === 'AssignmentPattern' ? p.value.left : p.value) : p.argument;
      if (p.type !== 'Property' || p.computed || p.key.type !== 'Identifier' || local.type !== 'Identifier') {
        for (const n of nodesOf(local)) if (n.type === 'Identifier') scope.set(n.name, unknownValue(n.name));
        continue;
      }
      let value = props[p.key.name] ?? known(undefined);
      // a default replaces undefined
      if (p.value.type === 'AssignmentPattern' && isKnown(value) && value.v === undefined) value = evaluate(p.value.right, scope);
      scope.set(local.name, value);
    }
    return scope;
  }
  // a call in the markup runs while it renders: what it may change is not known to the markup at all (a component
  // used there runs its setup and markup while it renders too)
  const effectfulMarkup = (markup, seen = new Set()) => effectful(markup) || [...nodesOf(markup, true)].some(n => {
    if (n.type !== 'JSXElement' || n.openingElement.name.type !== 'JSXIdentifier') return false;
    const f = locals.get(n.openingElement.name.name);
    if (!f || seen.has(f)) return false;
    seen.add(f);
    return effectful(f.params) || effectfulMarkup(f.body, seen);
  });
  const settled = (scope, markup) => effectfulMarkup(markup) ? invalidate(scope) : scope;
  // A component's setup, then its markup.
  function render(fn, env) {
    if (fn.body.type === 'JSXCodeBlock') {
      const scope = bindStatements(fn.body.body, env);
      return fn.body.render ? child(fn.body.render, settled(scope, fn.body.render)) : empty;
    }
    if (fn.body.type !== 'BlockStatement') return expression(fn.body, settled(new Map(env), fn.body));
    const ret = fn.body.body.findLast(s => s.type === 'ReturnStatement');
    const scope = bindStatements(fn.body.body.filter(s => s !== ret), env);
    return ret?.argument ? expression(ret.argument, settled(scope, ret.argument)) : empty;
  }

  // The component: its props' states, then its setup statements and its output.
  const { bind, domains } = propDomains(fn.params[0], eachCounts);
  // the props' combinations, made one at a time: the loop below stops at maxStates before the rest are made
  const assignments = function* (i = 0, a = {}) {
    if (i === domains.length) { yield a; return; }
    const d = domains[i];
    for (const v of d.values) yield* assignments(i + 1, { ...a, [d.list ? `#for ${d.name}` : d.name]: v });
  };
  for (const d of domains) if (d.list) assumptions.add(`${d.name} is checked at ${eachCounts.join(', ')} items`);
  if (fn.params.length > 1) unknown('U_TSRX_EXPRESSION', `${fn.id?.name ?? 'the component'} takes more than one parameter`);
  const states = [];
  stack.push(fn.id?.name);
  used.add(fn);
  for (const assignment of assignments()) {
    const rendered = render(fn, bind(assignment));
    for (const r of rendered) {
      const choices = merge(r.choices, assignment);
      if (choices) states.push({ html: r.html, choices });
      if (states.length > maxStates) break;
    }
    if (states.length > maxStates) break;
  }
  if (limited || states.length > maxStates) {
    unknown('U_TSRX_LIMIT', `the component has more than ${maxStates} states; only the first ${maxStates} are checked`);
    if (states.length > maxStates) states.length = maxStates;
  }
  return { states, unknowns, assumptions: [...assumptions], templateErrors: [...templateErrors.values()], dynamics: [], components: [...used], summarized: [...summarizedUsed].map(name => ({ name, local: locals.has(name) })) };
}

// The components defined in a module, by name: function declarations (exported or not) and consts bound to a function.
function localComponents(ast) {
  const out = new Map();
  for (const top of ast.body) {
    const n = /^Export/.test(top.type) ? top.declaration : top;
    if (n?.type === 'FunctionDeclaration' && n.id) out.set(n.id.name, n);
    if (n?.type === 'VariableDeclaration' && n.kind === 'const') for (const d of n.declarations) {
      if (d.id.type === 'Identifier' && /Function/.test(d.init?.type ?? '')) out.set(d.id.name, d.init);
    }
  }
  return out;
}
// Whether a component reads its children: a parameter or a property named children.
const readsChildren = fn => [...nodesOf([fn.params, fn.body])].some(n => (n.type === 'Identifier' && n.name === 'children') || (n.type === 'Property' && n.key?.name === 'children'));

// JSX text follows React's whitespace rules: lines are trimmed and blank lines dropped.
function jsxText(raw) {
  if (!/\n/.test(raw)) return raw;
  return raw.split(/\r?\n/).map((l, i, all) => i === 0 ? l.trimEnd() : i === all.length - 1 ? l.trimStart() : l.trim()).filter(Boolean).join(' ');
}
