// calc() of px lengths and numbers folded to the px constant the browsers compute (#60): calc(8px * -1) is -8px,
// calc(10px / 4 + 2px) is 4.5px. Only exact folds are made: a calc() with another unit (%, vw, em), a var(), a
// product of two lengths, a sum of a length and a number, a division by zero or by a length, or a result that is not
// a finite decimal (10px / 3) is left as written, for whatever reads the value to judge. A property that takes no
// negative length clamps a negative result to 0 (CSS Values 4 §10.12, "the value is clamped to the range allowed in
// the target context"); the e2e layout-calc-px.spec.mjs compares the results with getComputedStyle.
import { q, add, sub, mul, div, cmp, decimal } from './linear.ts';
import type { Rational } from './linear.ts';
import { mathFunction } from './math-functions.ts';

/** A number, or a px length. */
interface Term { value: Rational; length: boolean }

const zero = q(0);
// Properties (and shorthands) whose lengths, outside a function, are never negative.
const nonNegative = /^(?:padding(?:-\w+)*|scroll-padding(?:-\w+)*|(?:grid-)?(?:row-|column-)?gap|outline-width|outline|border(?:-(?:top|right|bottom|left|block|inline)(?:-(?:start|end))?)?(?:-width)?|(?:min-|max-)?(?:width|height|inline-size|block-size)|flex|flex-basis|font|font-size|line-height|border(?:-\w+)*-radius|border-spacing|perspective|columns|column-width|grid-(?:template|auto)-(?:columns|rows))$/;
// Those where a negative length is valid.
const signed = /^(?:margin(?:-\w+)*|scroll-margin(?:-\w+)*|inset(?:-\w+)*|top|right|bottom|left|letter-spacing|word-spacing|text-indent|outline-offset|vertical-align|translate|transform-origin|background-position(?:-[xy])?|object-position)$/;
// Functions whose arguments take the range of the property they stand in, and those that take a negative length.
const trackFunction = /^(?:minmax|repeat|fit-content)$/, signedFunction = /^(?:translate(?:x|y|z|3d)?|polygon)$/;

// Evaluates the body of one calc( … ) from text[start] to its closing parenthesis, or null.
function evaluate(text: string, start: number): Term & { end: number } | null {
  let i = start;
  const read = (pattern: RegExp): RegExpExecArray | null => { pattern.lastIndex = i; const m = pattern.exec(text); if (m) i = pattern.lastIndex; return m; }; // (sticky patterns)
  const space = () => read(/\s*/y);
  const operand = (): Term | null => {
    space();
    if (read(/(?:calc)?\(/y)) {
      const inner = sum(); space();
      return read(/\)/y) && inner;
    }
    const m = read(/([+-]?(?:\d+(?:\.\d+)?|\.\d+))(px)?(?![\w%(])/y);
    if (!m) return null;
    try { return { value: q(m[1].replace('+', '').replace(/^(-?)\./, '$10.')), length: m[2] !== undefined }; } catch { return null; } // (too many digits)
  };
  const product = (): Term | null => {
    let left = operand();
    while (left) {
      // (Spaces before anything else are left for a + or − after them.)
      const op = read(/\s*([*/])/y)?.[1];
      if (!op) return left;
      const right = operand();
      if (!right || (right.length && (left.length || op === '/')) || (op === '/' && cmp(right.value, zero) === 0)) return null;
      left = { value: (op === '*' ? mul : div)(left.value, right.value), length: left.length || right.length };
    }
    return null;
  };
  // + and − are binary only with whitespace on both sides (CSS Values 4 §10.1).
  const sum = (): Term | null => {
    let left = product();
    while (left) {
      const op = read(/\s+([+-])\s/y)?.[1];
      if (!op) return left;
      const right = product();
      if (right?.length !== left.length) return null;
      left = { value: (op === '+' ? add : sub)(left.value, right.value), length: left.length };
    }
    return null;
  };
  const result = sum(); space();
  return result && text[i] === ')' ? { ...result, end: i + 1 } : null;
}

/** What a negative length becomes in a property inside the open functions: itself, 0, or null (not known: left as written). */
function negative(property: string, value: Rational, open: readonly string[], text: string): Rational | null {
  // Inside a math function it is an operand: only the outermost result is clamped.
  if (open.some(name => mathFunction.test(name))) return value;
  const inner = open.at(-1);
  if (inner === undefined ? signed.test(property) : signedFunction.test(inner) || (inner === 'inset' && !/\bround\b/.test(text))) return value;
  return nonNegative.test(property) && open.every(name => trackFunction.test(name)) ? zero : null;
}

/** The value with each foldable calc() of px lengths replaced by its px constant (clamped for nonnegative properties). */
export function foldPxCalc<Value>(property: string, value: Value): Value | string {
  if (typeof value !== 'string' || !/calc\(/i.test(value)) return value;
  const lower = value.toLowerCase(), open: string[] = [];
  let out = '';
  // A string, an unquoted url(), a word or the start of a function, or its end. (A word is read once, to its end.)
  const token = /"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|url\([^)]*\)|[\w-]+\(?|[()]/g;
  for (let i = 0; ;) {
    token.lastIndex = i;
    const m = token.exec(lower);
    if (!m) return out + value.slice(i);
    const end = token.lastIndex, name = m[0].endsWith('(') ? m[0].slice(0, -1) : undefined;
    // (Not after a sign, +calc(…): it would become one token with the number.)
    if (name === 'calc' && lower[m.index - 1] !== '+') {
      const folded = evaluate(lower, end);
      const used = folded?.length ? cmp(folded.value, zero) < 0 ? negative(property, folded.value, open, lower) : folded.value : null;
      const text = used && decimal(used);
      if (folded && text) { out += `${value.slice(i, m.index)}${text}px`; i = folded.end; continue; }
    }
    if (name !== undefined) open.push(name); else if (m[0] === ')') open.pop();
    out += value.slice(i, end); i = end;
  }
}
