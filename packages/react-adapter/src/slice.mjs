// ADR-0032: the part of a React or Solid module a child's summary is made from (veriss-adapter-core's sliceModule).
// Only another function (a component or a helper: a function declaration, or a const bound to a function, through
// memo or forwardRef too) that the component does not reach is blanked. The analysis reads the module's other
// top-level declarations whatever the component renders (Linaria and StyleX styles, createGlobalStyle, the constants
// they interpolate), and the reads of a CSS Module's classes outside the component (which a rule matching nothing in
// it is left to): a function that reads a CSS Module's binding is kept.
import { parse } from '@babel/parser';
import { sliceModule, writtenNames, isCssModule } from 'veriss-adapter-core';
import { unwrap, isFunction } from './modules.mjs';

const functionOnly = st => {
  const d = st.type === 'ExportNamedDeclaration' || st.type === 'ExportDefaultDeclaration' ? st.declaration : st;
  if (d?.type === 'FunctionDeclaration') return true;
  return d?.type === 'VariableDeclaration' && d.declarations.every(x => isFunction(unwrap(x.init)));
};

/** The text of the module with the functions component name does not reach blanked (the text itself when it does not parse). */
export function reactSlice(text, name) {
  let body;
  try { body = parse(text, { sourceType: 'module', plugins: ['jsx', 'typescript'] }).program.body; } catch { return text; }
  const cssModuleNames = new Set(body.filter(st => st.type === 'ImportDeclaration' && isCssModule(st.source.value)).flatMap(st => st.specifiers.map(s => s.local.name)));
  return sliceModule(text, body, name, { blankable: st => functionOnly(st) && ![...writtenNames(st)].some(n => cssModuleNames.has(n)) });
}
