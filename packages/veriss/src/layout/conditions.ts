import postcss from 'postcss';
import { q, mul, div } from './linear.ts';

/** User preference media features, their values and the default each check assumes (the first). */
export const preferenceValues: Record<string, string[]> = { 'prefers-reduced-motion': ['no-preference', 'reduce'], 'prefers-color-scheme': ['light', 'dark'], 'prefers-contrast': ['no-preference', 'more', 'less', 'custom'], 'forced-colors': ['none', 'active'],
  // Input devices (#60), handled like the preferences: the layout is proved for a mouse (the first values), and the
  // paint checks also run for a touch screen (touchInput).
  hover: ['hover', 'none'], 'any-hover': ['hover', 'none'], pointer: ['fine', 'coarse', 'none'], 'any-pointer': ['fine', 'coarse', 'none'] };
/** The touch screen the paint checks also run for: no hover, a coarse pointer (a phone or a tablet). */
export const touchInput: string[] = ['hover:none', 'any-hover:none', 'pointer:coarse', 'any-pointer:coarse'];
export function parseCondition(params: string, kind: string): any {
  let name;
  if (kind === 'container') {
    if (params.includes(',')) throw new Error('Container query lists are outside this subset');
    const named = params.match(/^([a-zA-Z_][\w-]*)\s+(?=\()/);
    if (named) {
      name = named[1];
      if (['and', 'or', 'not', 'none', 'default', 'inherit', 'initial', 'unset', 'revert', 'revert-layer'].includes(name.toLowerCase())) throw new Error('Reserved container query name');
      params = params.slice(named[0].length);
    }
  }
  const groups = postcss.list.comma(params).map(part => {
    if (kind === 'media') {
      if (/^print(?:\s|$)/i.test(part)) return null;
      part = part.replace(/^(?:screen|all)(?:\s+and\s+|$)/i, '').trim();
      if (!part) return [];
    }
    const atoms = [];
    for (const term of part.split(/\s+and\s+/i)) {
      if (!/^\([^()]+\)$/.test(term.trim())) throw new Error(`Unsupported ${kind} condition: ${params}`);
      const value = term.trim().slice(1, -1).trim();
      // A length: px, or a count of a font size the engine resolves (unit): rem and em in a media query are the initial
      // font size, the user's default (F125: measured, whatever the root's; unit 'initial'); rem in a container query is
      // the root element's font size (unit 'rem'); em there (the container's own font size) is not modeled.
      const push = (feature: string, relation: string, size: string, unit = 'px') => {
        const u = unit.toLowerCase();
        if (u === 'px') atoms.push({ feature: feature.toLowerCase(), relation, value: q(size) });
        else if (kind === 'media') atoms.push({ feature: feature.toLowerCase(), relation, value: q(size), unit: 'initial' });
        else if (u === 'rem') atoms.push({ feature: feature.toLowerCase(), relation, value: q(size), unit: 'rem' });
        else throw new Error(`Unsupported ${kind} condition: ${params} (em in a container query is the container's font size, not modeled)`);
      };
      let m;
      // orientation: portrait is height >= width, landscape is width > height (Media Queries 4).
      // User preferences: not geometry. They become paint-only states (see parseLayoutCSS).
      if (kind === 'media' && (m = value.match(/^(prefers-reduced-motion|prefers-color-scheme|prefers-contrast|forced-colors|hover|any-hover|pointer|any-pointer)\s*:\s*([a-z-]+)$/i))) {
        const feature = m[1].toLowerCase(), v = m[2].toLowerCase();
        if (!preferenceValues[feature].includes(v)) throw new Error(`Unsupported ${feature} value: ${v}`);
        atoms.push({ feature, preference: v });
      }
      // Device resolution: dppx (x), dpi (÷ 96), dpcm (× 2.54 ÷ 96), and the -webkit- device-pixel-ratio forms.
      else if (kind === 'media' && (m = value.match(/^(min-|max-)?resolution\s*:\s*(\d+(?:\.\d{1,20})?)(dppx|x|dpi|dpcm)$/i))) {
        const n = q(m[2]), unit = m[3].toLowerCase(), dppx = unit === 'dpi' ? div(n, q(96)) : unit === 'dpcm' ? div(mul(n, q('2.54')), q(96)) : n;
        atoms.push({ feature: 'resolution', relation: !m[1] ? '=' : m[1].toLowerCase() === 'min-' ? '>=' : '<=', value: dppx });
      }
      else if (kind === 'media' && (m = value.match(/^-webkit-(min-|max-)?device-pixel-ratio\s*:\s*(\d+(?:\.\d{1,20})?)$/i))) atoms.push({ feature: 'resolution', relation: !m[1] ? '=' : m[1].toLowerCase() === 'min-' ? '>=' : '<=', value: q(m[2]) });
      else if (kind === 'media' && (m = value.match(/^orientation\s*:\s*(portrait|landscape)$/i))) atoms.push({ feature: 'orientation', relation: m[1].toLowerCase() === 'portrait' ? '>=' : '>', value: q(0), orientation: m[1].toLowerCase() });
      else if ((m = value.match(/^(min|max)-(width|height|inline-size|block-size)\s*:\s*(\d+(?:\.\d{1,20})?)(px|r?em)$/i))) push(m[2], m[1].toLowerCase() === 'min' ? '>=' : '<=', m[3], m[4]);
      else if ((m = value.match(/^(width|height|inline-size|block-size)\s*(<=|>=|<|>|=)\s*(\d+(?:\.\d{1,20})?)(px|r?em)$/i))) push(m[1], m[2], m[3], m[4]);
      else if ((m = value.match(/^(\d+(?:\.\d{1,20})?)(px|r?em)\s*(<=|<)\s*(width|height|inline-size|block-size)(?:\s*(<=|<)\s*(\d+(?:\.\d{1,20})?)(px|r?em))?$/i))) {
        push(m[4], m[3] === '<' ? '>' : '>=', m[1], m[2]); if (m[5]) push(m[4], m[5], m[6], m[7]);
      } else throw new Error(`Unsupported ${kind} condition: ${params}`);
      if (kind === 'media' && atoms.some(atom => atom.feature.includes('-size'))) throw new Error('Media queries use width/height, not logical size features');
    }
    return atoms;
  }).filter(Boolean);
  // listed: the queries of the list (a print query is dropped from groups, which are the ones that can match a screen).
  return { kind, name, groups, listed: postcss.list.comma(params).length, params };
}
