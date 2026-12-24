// A style attribute is a list of declarations (CSS Style Attributes §2), parsed as CSS Syntax 3 "consume a list of
// declarations": an at-rule is consumed up to its ; or the end of its {} block, an ident starts a declaration that runs
// to the next ; outside blocks, and anything else (a nested rule, a stray {) is dropped up to the next ;. A } outside
// a block, or a {} block in the value of a property, makes the declaration invalid. Measured in Chromium, Firefox and
// WebKit (e2e/layout-style-attribute.spec.mjs).
//
// styleDeclarations returns the declarations the browser keeps as CSS text that holds no brace outside a string (so
// `* { css }` is one rule, and nothing in the attribute reaches another element), comments turned into spaces and
// strings and blocks left open at the end of the attribute closed (the end of input closes them); the pieces the
// browser drops, each with why; and unknown, a reason the attribute is not modeled (a custom property whose value
// holds a {} block: valid, but the CSS parser here would read it as a rule). declarations lists the kept ones as
// {property (lowercase; a custom property as written), value (without !important), important}.

const closers: Record<string, any> = { '(': ')', '[': ']', '{': '}' };
const identStart = /[A-Za-z_\-\u0080-￿\\]/;

export function styleDeclarations(text: string): any {
  const source = String(text);
  let i = 0;
  // Reads one component value at i (a string, a comment, a block or one character) and returns its CSS text and what
  // it holds: brace (a {} block or a } anywhere in it), stray (a closer with no opener, at its own level).
  const consume = (): any => {
    const c = source[i];
    if (c === '/' && source[i + 1] === '*') { const end = source.indexOf('*/', i + 2); i = end < 0 ? source.length : end + 2; return { css: ' ' }; }
    if (c === '\\') { const out = source.slice(i, i + 2); i += 2; return { css: out }; }
    if (c === '"' || c === "'") {
      let out = c; i++;
      while (i < source.length && source[i] !== c) {
        // A newline ends a string unclosed (a bad string): the declaration is invalid.
        if (source[i] === '\n') return { css: out, bad: true };
        if (source[i] === '\\') { out += source.slice(i, i + 2); i += 2; continue; }
        out += source[i++];
      }
      i++;
      return { css: out + c };
    }
    // An unquoted url( is one token up to its ): a ; or a brace inside it is part of the URL.
    const url = /^url\(\s*(?=[^'"\s])/i.exec(source.slice(i, i + 6 + 64));
    if (url) {
      const end = source.indexOf(')', i + url[0].length);
      const out = end < 0 ? `${source.slice(i)})` : source.slice(i, end + 1);
      i = end < 0 ? source.length : end + 1;
      return { css: out };
    }
    if (closers[c]) {
      let out = c, brace = c === '{'; i++;
      while (i < source.length && source[i] !== closers[c]) {
        const part: any = consume();
        out += part.css; brace ||= part.brace; if (part.bad) return { css: out, bad: true, brace };
      }
      i++;
      return { css: out + closers[c], brace };
    }
    i++;
    return { css: c, ...(c === '}' ? { brace: true, stray: true } : c === ')' || c === ']' ? { stray: true } : {}) };
  };
  const kept = [], dropped = [];
  let unknown;
  while (i < source.length) {
    if (/[\s;]/.test(source[i])) { i++; continue; }
    if (source[i] === '/' && source[i + 1] === '*') { consume(); continue; }
    const start = i;
    if (source[i] === '@') {
      // An at-rule: up to a ; or the end of its block.
      while (i < source.length && source[i] !== ';') { const part = consume(); if (part.css.startsWith('{') && part.css.length > 1) break; }
      dropped.push({ text: source.slice(start, i).trim(), reason: 'an at-rule, which a style attribute cannot hold' });
      continue;
    }
    // Up to the next ; outside blocks.
    let css = '', brace = false, stray = false, bad = false;
    while (i < source.length && source[i] !== ';') { const part = consume(); css += part.css; brace ||= part.brace; stray ||= part.stray; bad ||= part.bad; }
    const written = source.slice(start, i).trim();
    const declaration = /^\s*(-?-?[A-Za-z_\u0080-￿][\w\-\u0080-￿]*)\s*:/.exec(css);
    if (!identStart.test(source[start]) || !declaration) dropped.push({ text: written, reason: identStart.test(source[start]) ? 'not a declaration (no colon after the property name)' : 'not a declaration (a rule cannot be written in a style attribute)' });
    else if (bad) dropped.push({ text: written, reason: 'a string broken by a newline' });
    else if (stray) dropped.push({ text: written, reason: `a ${/\}/.test(css) ? '}' : 'closing bracket'} with no opening one, which makes the declaration invalid` });
    else if (brace && !declaration[1].startsWith('--')) dropped.push({ text: written, reason: 'a {} block in its value, which no property takes' });
    else if (brace) unknown ??= `the custom property ${declaration[1]} holds a {} block`;
    else kept.push(css.trim());
  }
  const declarations = kept.map(css => {
    const colon = css.indexOf(':'), name = css.slice(0, colon).trim(), value = css.slice(colon + 1).trim(), important = /!\s*important\s*$/i.test(value);
    return { property: name.startsWith('--') ? name : name.toLowerCase(), value: important ? value.replace(/!\s*important\s*$/i, '').trim() : value, important };
  });
  return { css: kept.join('; '), declarations, dropped, ...(unknown ? { unknown } : {}) };
}
