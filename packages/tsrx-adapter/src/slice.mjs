// ADR-0032: the part of a .tsrx module a component's summary is made from (veriss-adapter-core's sliceModule).
import { parseModule } from '@tsrx/core';
import { sliceModule } from 'veriss-adapter-core';

/** The text of the module with what component name does not reach blanked (the text itself when it does not parse). */
export function componentSlice(text, name) {
  let body;
  try { body = parseModule(text, 'component.tsrx').body; } catch { return text; }
  return sliceModule(text, body, name);
}
