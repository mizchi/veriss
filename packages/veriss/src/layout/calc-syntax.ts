import { mathFunction, mathStart } from './math-functions.ts';

// F89: in a math function (calc, min, max, clamp, …) + and − are operators only with white space on both sides
// (CSS Values 4 §10.1): 100%-10px and 100% -10px are an operand followed by a signed number, so the value is invalid
// and the browser drops the declaration (measured in Chromium, Firefox and WebKit). * and / need no space.

/** The first operator without its spaces (as written, e.g. "100%-10px"), or null when the value is fine or not judged. */
export function calcOperatorProblem(value: unknown): string | null {
  const text = String(value);
  let found: string | null = null;
  // Reads the arguments of a math function from i (just after its "("); returns the index after its ")", or null where
  // the reading stops: at a problem (found), or at something not judged here.
  const args = (start: number): number | null => {
    let i = start, expectOperand = true, operandStart = i;
    const read = (pattern: RegExp): string | undefined => { pattern.lastIndex = i; const m = pattern.exec(text)?.[0]; if (m) i = pattern.lastIndex; return m; }; // (sticky patterns)
    for (;;) {
      const spaced = read(/\s+/y) !== undefined;
      if (read(/\)/y)) return i;
      if (read(/,/y)) { expectOperand = true; continue; }
      if (!expectOperand) {
        if (read(/[*/]|[+-](?=\s)/y)) {
          if (spaced || /[*/]/.test(text[i - 1])) { expectOperand = true; continue; }
          i--;
        }
        if (read(/[+-]\s*[^\s,)]*/y)) found = text.slice(operandStart, i);
        return null;
      }
      operandStart = i;
      const name = read(/-?-?[a-z_][\w-]*\(/iy)?.slice(0, -1);
      if (name !== undefined || read(/\(/y)) {
        const end = name === undefined || mathFunction.test(name) ? args(i) : skip(i);
        if (end === null) return null;
        i = end;
      } else if (!read(/[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?(?:%|[a-z]+)?|-?[a-z_][\w-]*/iy)) return null;
      expectOperand = false;
    }
  };
  // The index after the ")" that closes the parenthesis opened before i.
  const skip = (i: number): number | null => {
    const parenthesis = /[()]/g;
    parenthesis.lastIndex = i;
    for (let depth = 1; depth;) { const m = parenthesis.exec(text); if (!m) return null; depth += m[0] === '(' ? 1 : -1; }
    return parenthesis.lastIndex;
  };
  for (const m of text.matchAll(mathStart)) if (args(m.index + m[0].length) === null) break;
  return found;
}
