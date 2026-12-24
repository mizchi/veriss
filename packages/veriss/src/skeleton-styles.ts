// Each part is one inert i in the shadow canvas. Keep :nth-child specificity so that
// declarations factored out of a responsive override still win over the base rules.
function selectorList(parts: number[], count: number) {
  const ids = parts.filter((i) => i !== 0).sort((a, b) => a - b);
  const nth = (n: number | string) => 'i:nth-child(' + n + ')';
  let items = ids.map(nth).join(',');
  if (ids.length > 1) {
    const first = ids[0], last = ids.at(-1), step = ids[1] - first;
    const stride = ids.every((id: number, i: number) => id === first + i * step);
    if (stride && last! + step > count) {
      const coefficient = step === 1 ? 'n' : step + 'n';
      items = nth(first === step ? coefficient : coefficient + '+' + first);
    } else if (stride && first === 1 && step === 1) {
      items = nth('-n+' + last);
    }
  }
  return [parts.includes(0) ? 'div' : '', items].filter(Boolean).join(',');
}

function append(map: Map<any, any>, key: string, value: any) {
  if (!map.has(key)) map.set(key, []);
  map.get(key).push(value);
}

function styleBlock(rows: any, count: number) {
  const byRule = new Map(), byDeclaration = new Map();
  for (const [part, declarations] of rows) {
    append(byRule, declarations.join(';'), part);
    for (const declaration of declarations) append(byDeclaration, declaration, part);
  }
  // Compare grouping whole rules with grouping individual declarations by selector set.
  // Within a media block each part has exactly one value for each property.
  const rules = [...byRule].map(([body, parts]) => selectorList(parts, count) + '{' + body + '}').join('');
  const bySelector = new Map();
  for (const [declaration, parts] of byDeclaration) append(bySelector, selectorList(parts, count), declaration);
  const shared = [...bySelector].map(([selector, list]) => selector + '{' + list.join(';') + '}').join('');
  return shared.length < rules.length ? shared : rules;
}

export function geometryRules(groups: Map<any, any>, count: number): string {
  let css = styleBlock(groups.get('') ?? [], count);
  const media = [];
  for (const [query, rows] of groups) {
    if (!query) continue;
    const body = styleBlock(rows, count);
    const previous: any = media.at(-1);
    if (previous?.body === body) previous.queries.push(query);
    else media.push({queries: [query], body});
  }
  for (const {queries, body} of media) css += '@media ' + queries.join(',') + '{' + body + '}';
  return css;
}
