// calc() of px lengths and numbers folded to the px constant the browsers compute (#60): calc(8px * -1) is -8px,
// calc(10px / 4 + 2px) is 4.5px. Only exact folds are made: a calc() with another unit (%, vw, em), a var(), a
// product of two lengths, a sum of a length and a number, a division by zero or by a length, or a result that is not
// a finite decimal (10px / 3) is left as written, for whatever reads the value to judge. A property that takes no
// negative length clamps a negative result to 0 (CSS Values 4 §10.12, "the value is clamped to the range allowed in
// the target context"); the e2e layout-calc-px.spec.mjs compares the results with getComputedStyle.
import { q, add, sub, mul, div, cmp, decimal } from './linear.mjs';

const zero = q(0);
// Properties (and shorthands) whose lengths are never negative.
const nonNegative = /^(?:padding(?:-\w+)*|scroll-padding(?:-\w+)*|gap|row-gap|column-gap|outline-width|outline|border(?:-(?:top|right|bottom|left|block|inline)(?:-(?:start|end))?)?(?:-width)?|(?:min-|max-)?(?:width|height|inline-size|block-size)|flex-basis|font-size|line-height|border(?:-\w+)*-radius|perspective)$/;

// Evaluates the body of one calc( … ) from text[start] to its closing parenthesis: {value, length, end} or null.
function evaluate(text, start) {
  let i = start;
  const space = () => { while (/\s/.test(text[i] ?? '')) i++; };
  const operand = () => {
    space();
    if (text.startsWith('calc(', i) || text[i] === '(') {
      i += text[i] === '(' ? 1 : 5;
      const inner = sum(); space();
      if (!inner || text[i] !== ')') return null;
      i++; return inner;
    }
    const m = /^([+-]?(?:\d+(?:\.\d+)?|\.\d+))(px)?(?![\w%(])/.exec(text.slice(i));
    if (!m) return null;
    i += m[0].length;
    let value;
    try { value = q(m[1].replace(/^\+/, '').replace(/^(-?)\./, '$10.')); } catch { return null; }
    return { value, length: Boolean(m[2]) };
  };
  const product = () => {
    let left = operand();
    for (;;) {
      if (!left) return null;
      const before = i;
      space();
      const op = text[i];
      // Not an operator here: give the whitespace back, which a + or − after it needs (sum).
      if (op !== '*' && op !== '/') { i = before; return left; }
      i++;
      const right = operand();
      if (!right) return null;
      if (op === '*') { if (left.length && right.length) return null; left = { value: mul(left.value, right.value), length: left.length || right.length }; }
      else { if (right.length || cmp(right.value, zero) === 0) return null; left = { value: div(left.value, right.value), length: left.length }; }
    }
  };
  // + and − are binary only with whitespace on both sides (CSS Values 4 §10.1).
  const sum = () => {
    let left = product();
    for (;;) {
      if (!left) return null;
      const m = /^\s+([+-])\s+/.exec(text.slice(i));
      if (!m) return left;
      i += m[0].length;
      const right = product();
      if (!right || right.length !== left.length) return null;
      left = { value: m[1] === '+' ? add(left.value, right.value) : sub(left.value, right.value), length: left.length };
    }
  };
  const result = sum(); space();
  return result && text[i] === ')' ? { ...result, end: i + 1 } : null;
}

/** The value with each foldable calc() of px lengths replaced by its px constant (clamped for nonnegative properties). */
export function foldPxCalc(property, value) {
  if (typeof value !== 'string' || !/calc\(/i.test(value)) return value;
  let out = '', i = 0;
  const lower = value.toLowerCase();
  while (i < value.length) {
    const at = lower.indexOf('calc(', i);
    if (at < 0 || (at > 0 && /[\w-]/.test(value[at - 1]))) { if (at < 0) { out += value.slice(i); break; } out += value.slice(i, at + 5); i = at + 5; continue; }
    out += value.slice(i, at);
    const folded = evaluate(lower, at + 5);
    if (!folded || !folded.length) { out += value.slice(at, at + 5); i = at + 5; continue; }
    const clamped = nonNegative.test(property) && cmp(folded.value, zero) < 0 ? zero : folded.value;
    const text = decimal(clamped);
    if (text === null) { out += value.slice(at, at + 5); i = at + 5; continue; }
    out += `${text}px`; i = folded.end;
  }
  return out;
}
