import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {readVerissAttribute} from '../src/veriss-attribute.mjs';
import {analyzeHTML} from '../src/html.mjs';

// data-veriss is a declaration list in the grammar of a CSS declaration block. It is read without postcss, since the
// browser runtime (veriss/runtime) reads it too.
test('data-veriss reads every name veriss takes from an element', () => {
  const {values, problems} = readVerissAttribute(`noshift: title; noshift-on: open loading; skeleton: outlet; text: free;
    a11y-equivalent: edit; a11y-essential: 'fixed control panel'; max-length: 40; chars: "0-9;'"; lines: 1; items: 2..4`);
  assert.deepEqual(problems, []);
  assert.deepEqual(values, {noshift: 'title', noshiftOn: ['open', 'loading'], skeleton: 'outlet', text: 'free', a11yEquivalent: 'edit',
    a11yEssential: 'fixed control panel', maxLength: 40, characters: "0-9;'", lines: 1, items: {min: 2, max: 4}});
  assert.deepEqual(readVerissAttribute('skeleton: placeholder; /* a comment */ a11y-essential: map').values, {skeleton: 'placeholder', a11yEssential: 'map'});
});

test('a data-veriss value that does not parse is a problem, never dropped', () => {
  for (const text of ['noshift', 'noshift: a b', 'noshift-on: ', 'skeleton: block', 'text: any', "a11y-essential: ''", 'chars: "open',
    'max-length: 4 }', 'x: 1', '/* open', 'noshift: a; noshift: b']) {
    assert.ok(readVerissAttribute(text).problems.length, text);
  }
  assert.deepEqual(readVerissAttribute('noshift: a; noshift: a').problems, []);
});

test('the names other modules read from the attribute are attribute-only: an @veriss rule giving one is an error', () => {
  for (const decl of ['noshift: a', 'noshift-on: open', 'skeleton: outlet', 'text: free', 'a11y-equivalent: edit', "a11y-essential: 'map'"]) {
    const r = analyzeHTML('<div class="a"></div>', {name: 'Page', css: `.a{width:10px}@veriss .a { ${decl} }`, viewport: {min: 320, max: 800}});
    assert.ok(r.diagnostics.some(d => d.code === 'E_CONTRACT_SYNTAX' && /attribute/.test(d.message)), `${decl}: ${r.diagnostics.map(d => d.code)}`);
  }
  // Control: in the attribute, the same declarations are read without a problem.
  const r = analyzeHTML('<div class="a" data-veriss="noshift: a; skeleton: outlet"></div>', {name: 'Page', css: '.a{width:10px}', viewport: {min: 320, max: 800}});
  assert.equal(r.status, 'verified', r.diagnostics.map(d => d.message).join('\n'));
});

// Review of #255 (CodeRabbit).
import {retiredAttributes, verissValue} from '../src/veriss-attribute.mjs';

test('a name inherited from Object.prototype is not a veriss name, and no key is read from the prototype', () => {
  assert.ok(readVerissAttribute('constructor: x').problems.length);
  assert.equal(verissValue('', 'constructor'), undefined);
  assert.equal(verissValue('noshift: a', 'toString'), undefined);
});

test('the replacement an old attribute names parses back to the value it had', () => {
  for (const [attribute, value, key] of [['data-a11y-essential', "the control's proportions", 'a11yEssential'], ['data-text-chars', 'a\\b\'"', 'characters'],
    ['data-text-chars', ' A ', 'characters'], ['data-a11y-equivalent', 'edit', 'a11yEquivalent'], ['data-noshift-on', 'open loading', 'noshiftOn']]) {
    const {values, problems} = readVerissAttribute(retiredAttributes[attribute](value));
    assert.deepEqual(problems, [], `${attribute}=${value}: ${retiredAttributes[attribute](value)}`);
    assert.deepEqual(values[key], key === 'noshiftOn' ? value.split(' ') : value);
  }
});

test('the message for an old attribute keeps its value as written (a space in chars is a character)', () => {
  const r = analyzeHTML('<p class="a" data-text-chars=" A ">x</p>', {name: 'Page', css: '.a{width:10px}', viewport: {min: 320, max: 800}});
  const d = r.diagnostics.find(d => d.code === 'E_CONTRACT_SYNTAX');
  assert.ok(d?.message.includes("chars: ' A '"), d?.message);
});
