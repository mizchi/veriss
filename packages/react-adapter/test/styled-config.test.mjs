// styled-components .attrs(...) and .withConfig({ shouldForwardProp }) (#26, the prerequisite of reporting props that
// leak to the DOM): attrs are props the component passes itself (they win over the element's own), and a
// shouldForwardProp that excludes a literal set of names keeps those off the DOM. Checked against styled-components'
// own server render (structure without class values, as styled-components.test.mjs does).
import test from 'node:test';
import assert from 'node:assert/strict';
import {expandReact} from '../src/index.mjs';

const shape = html => html.replace(/ class="[^"]*"/g, '').replace(/<!--isle-boundary:[^>]*-->/g, '').replace(/ data-veriss-src-line="\d+"/g, '').replace(/\s*\/>/g, '>').replace(/>\s+</g, '><').trim();
const agrees = async (source, props = {}) => {
  const {renderStyled} = await import('./ssr.mjs');
  const r = expandReact(source, {});
  assert.deepEqual(r.unknowns, []);
  for (const s of r.states) {
    const {html} = await renderStyled(source, {...props, ...s.choices}, {});
    assert.equal(shape(s.html), shape(html), JSON.stringify(s.choices));
  }
  return r;
};

const source = `import styled from 'styled-components';
const HIDDEN = ['variant', 'tone'];
const BLOCKED = new Set(['size2']);
const Box = styled.div.withConfig({ shouldForwardProp: prop => !HIDDEN.includes(prop) })\`padding: \${p => p.variant === 'big' ? '16px' : '4px'};\`;
const Field = styled.input.attrs({ type: 'checkbox', 'aria-label': 'Agree' })\`width: 20px;\`;
const Tag = styled.span.withConfig({ shouldForwardProp: prop => !['tone'].includes(prop) }).attrs({ role: 'note' })\`color: red;\`;
const Pill = styled('button').attrs(() => ({ type: 'button' })).withConfig({ shouldForwardProp: (prop) => { return !BLOCKED.has(prop); } })\`margin: 0;\`;
export default function C({big}) {
  return <Box variant={big ? 'big' : 'small'} tone="x" title="t" $t="1"><Field type="text" /><Tag tone="a" $q="1" data-x="1" role="x">x</Tag><Pill size2="3" title="p">go</Pill></Box>;
}`;

test('attrs win over the element props and render; shouldForwardProp keeps its names off the DOM', async () => {
  const r = await agrees(source);
  const html = r.states[0].html;
  assert.match(html, /<input[^>]* type="checkbox" aria-label="Agree"/);
  assert.doesNotMatch(html, /variant=|tone=|size2=/);
  assert.match(html, /<span[^>]* data-x="1" role="note"/);
  assert.match(html, /<button[^>]* title="p" type="button"/);
});

test('attrs feed the styles too (a prop the template reads)', () => {
  const r = expandReact(`import styled from 'styled-components';
const Box = styled.div.attrs({ $size: 'big' })\`padding: \${p => p.$size === 'big' ? '16px' : '4px'};\`;
export default function C() { return <Box $size="small" />; }`, {});
  assert.deepEqual(r.unknowns, []);
  assert.match(r.css, /padding:16px/);
  assert.doesNotMatch(r.css, /padding:4px/);
});

test('a config the analysis does not read is Unknown, naming it', () => {
  const unknownOf = decl => expandReact(`import styled from 'styled-components';
import isPropValid from '@emotion/is-prop-valid';
const Box = ${decl}\`margin: 0;\`;
export default function C() { return <Box title="t" />; }`, {}).unknowns;
  for (const decl of [
    "styled.div.withConfig({ shouldForwardProp: prop => isPropValid(prop) })",
    "styled.div.attrs(p => ({ title: p.label }))",
    "styled.div.attrs({ style: { color: 'red' } })",
  ]) {
    const u = unknownOf(decl);
    assert.ok(u.some(x => x.code === 'U_STYLED_CONFIG'), `${decl}: ${JSON.stringify(u)}`);
  }
});
