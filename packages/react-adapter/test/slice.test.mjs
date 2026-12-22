// ADR-0032: the part of a React or Solid module a child's summary is made from (reactSlice).
import test from 'node:test';
import assert from 'node:assert/strict';
import { reactSlice } from '../src/slice.mjs';

const at = (text, needle) => { const before = text.slice(0, text.indexOf(needle)).split('\n'); return [before.length, before.at(-1).length]; };

test('a function the component does not reach is blanked, at the lines and columns it held', () => {
  const text = "import { x } from './x';\nfunction Other() {\n  return <p>o</p>;\n}\nconst Mid = memo(() => <i />);\nexport function Card() { return <b>{x}</b>; }\n";
  const slice = reactSlice(text, 'Card');
  assert.doesNotMatch(slice, /Other|Mid/);
  assert.match(slice, /import \{ x \}/);
  assert.deepEqual(at(slice, 'export function Card'), at(text, 'export function Card'));
});

test('what the component reaches by name is kept, through other declarations too', () => {
  const text = 'const pad = 8;\nfunction size() { return pad; }\nfunction Badge() { return <i />; }\nexport function Card() { return <b style={{width: size()}}><Badge /></b>; }\n';
  assert.equal(reactSlice(text, 'Card'), text);
});

test('a function that reads a CSS Module binding is kept: its reads leave the rules it matches to it', () => {
  const text = "import styles from './a.module.css';\nfunction Other() { return <p className={styles.other} />; }\nexport function Card() { return <b className={styles.card} />; }\n";
  assert.equal(reactSlice(text, 'Card'), text);
});

test('a declaration other than a function is kept: the analysis reads the module\'s styles whatever the component renders', () => {
  const text = "import { css } from '@linaria/core';\nconst other = css`color: red;`;\nconst Global = createGlobalStyle`body { margin: 0; }`;\nexport function Card() { return <b />; }\n";
  assert.equal(reactSlice(text, 'Card'), text);
});

test('an edit inside a blanked function that keeps its lines and its last line leaves the slice as it was', () => {
  const text = w => `function Other() {\n  return <p style={{width: ${w}}} />;\n}\nexport function Card() { return <b />; }\n`;
  assert.equal(reactSlice(text(100), 'Card'), reactSlice(text(20000), 'Card'));
});

test('a module that does not parse, or does not declare the component, is its own slice', () => {
  assert.equal(reactSlice('export function Card( {', 'Card'), 'export function Card( {');
  const text = 'function Other() { return <p />; }\nexport { Other as Card };\n';
  assert.equal(reactSlice(text, 'Card'), text);
});
