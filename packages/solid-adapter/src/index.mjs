// veriss-solid: Solid components checked by veriss. One implementation: the React adapter reads JSX in Solid's dialect
// (jsx: 'solid': class, classList, style objects as Solid writes them, and solid-js's Show / For / Index / Switch /
// Match as branches) and solid-styled-components' styled and css. This package names that entry point, and names its
// Unknowns for Solid (U_SOLID_*, where the React adapter says U_REACT_*).
import { expandReact, analyzeReact } from 'veriss-react';

const solidCode = code => code.replace(/^U_REACT_/, 'U_SOLID_');
const renamed = list => list?.map(u => ({ ...u, code: solidCode(u.code) }));

export function expandSolid(source, options = {}) {
  const out = expandReact(source, { ...options, jsx: 'solid' });
  return { ...out, unknowns: renamed(out.unknowns) };
}

export function analyzeSolid(source, options = {}) {
  const out = analyzeReact(source, { ...options, jsx: 'solid' });
  return { ...out, unknowns: renamed(out.unknowns) };
}
