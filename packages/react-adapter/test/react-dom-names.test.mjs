// src/react-dom-names.mjs is generated from the installed react-dom (scripts/react-dom-names.mjs): it must be current.
// Its own file: generating renders every name once, and React warns once per name and process.
import test from 'node:test';
import assert from 'node:assert/strict';
import {reactDomNames} from '../scripts/react-dom-names.mjs';

test('src/react-dom-names.mjs is current with the installed react-dom', async () => {
  const vendored = await import('../src/react-dom-names.mjs');
  const {version, names, falseTaken} = reactDomNames();
  assert.equal(vendored.reactDomVersion, version, 'regenerate: node scripts/react-dom-names.mjs > src/react-dom-names.mjs');
  assert.deepEqual([...vendored.reactPropNames], names);
  assert.deepEqual([...vendored.falseTaken], falseTaken);
});
