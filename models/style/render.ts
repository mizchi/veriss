// Layout values (layout.ts) to elements, for any UI library whose element factory has the shape h(type, props, ...children):
// React's createElement, Solid's h (solid-js/h), Vue's h, Preact's h. `compile` gives the CSS once; `render` builds the
// element tree with the classes the CSS selects, and puts content in the slots. In L1 the content of a slot never changes a
// box (e2e/layout-lean-nest.spec.mjs), so the layout the CSS gives is the one the Lean oracle computes for the value.
import { nestedCSS } from '../layout/nest.mjs';
import { toConfig, type Container, type Flex, type Grid, type Inner, type Px, type Text } from './layout.ts';

export interface Sheet {
  /** The CSS of the layout: a rule for the root class and one for each item. */
  readonly css: string;
  /** The root element's class; item k (in document order) has the class `${className}-${k}`. */
  readonly className: string;
  readonly root: Container;
  /** The nested L1 configuration (the Lean oracle's input). */
  readonly config: object;
  /** veriss's text contracts (its `boxes` option) of the slots that declare their text, by the item's selector. */
  readonly boxes: Readonly<Record<string, object>>;
  /** The slots that declare their text, with their items' selectors. */
  readonly texts: readonly { readonly name: string; readonly selector: string; readonly text: Text }[];
}

export type H<N> = (type: string, props: Record<string, unknown>, ...children: unknown[]) => N;

const ident = /^[A-Za-z_][A-Za-z0-9_-]*$/;

export function compile(root: Grid, className: string): Sheet;
export function compile(root: Flex, className: string, size: { readonly height: Px }): Sheet;
export function compile(root: Container, className: string, size?: { readonly height: Px }): Sheet {
  if (!ident.test(className)) throw new SyntaxError(`${JSON.stringify(className)} is not a CSS class name`);
  let config: object;
  if (root.kind === 'grid') config = toConfig(root);
  else if (size && size.height >= 0) config = toConfig(root, size);
  else throw new RangeError('a root flex row needs a height of 0 or more');
  // The font a slot's contract measures with is the one its item is set in: written here from the contract, so the two
  // cannot disagree. Content never changes an L1 box (e2e/layout-lean-nest.spec.mjs), so these rules leave the layout alone.
  const rules: string[] = [], boxes: Record<string, object> = {};
  const texts = textSlots(root).map(({ index, name, text }) => ({ name, selector: `.${className}-${index}`, text }));
  texts.forEach(({ selector, text }) => {
    const { font, wrap, ...string } = text;
    rules.push(`${selector}{font:${font.weight ?? 400} ${font.size}px/${font.lineHeight}px ${JSON.stringify(font.family)}${wrap === 'nowrap' ? ';white-space:nowrap' : wrap === 'anywhere' ? ';overflow-wrap:anywhere' : ''}}`);
    boxes[selector] = { text: { font: { weight: 400, ...font }, ...string }, ...(wrap ? { wrap } : {}) };
  });
  return { css: nestedCSS(config, { root: className, box: `${className}-` }) + rules.join(''), className, root, config, boxes, texts };
}

/** The slots that declare their text, with their items' document indices (the order of the classes). */
function textSlots(root: Container): { index: number; name: string; text: Text }[] {
  const out: { index: number; name: string; text: Text }[] = [];
  let k = 0;
  const walk = (c: Container) => {
    for (const x of c.kind === 'grid' ? c.cells : c.items) {
      const index = k++;
      if (x.child?.kind === 'slot') { if (x.child.text) out.push({ index, name: x.child.name, text: x.child.text }); }
      else if (x.child) walk(x.child);
    }
  };
  walk(root);
  return out;
}

const slotNames = (c: Container, into = new Set<string>()): Set<string> => {
  for (const x of c.kind === 'grid' ? c.cells : c.items) {
    if (x.child?.kind === 'slot') into.add(x.child.name);
    else if (x.child) slotNames(x.child, into);
  }
  return into;
};

/**
 * The element tree of `sheet`: `div`s with the sheet's classes, `slots[name]` in the items that hold `slot(name)`.
 * `classProp` is the name of the class attribute ('className' for React). A slot left out is empty; a name that no slot
 * has throws (a misspelt slot would otherwise drop its content without a word).
 */
export function render<N>(sheet: Sheet, h: H<N>, slots: Readonly<Record<string, unknown>> = {}, { classProp = 'class' } = {}): N {
  const names = slotNames(sheet.root);
  for (const name of Object.keys(slots)) if (!names.has(name)) throw new ReferenceError(`no slot named ${JSON.stringify(name)} (slots: ${[...names].join(', ') || 'none'})`);
  let k = 0;
  const inner = (child: Inner | undefined): unknown[] => {
    if (!child) return [];
    if (child.kind === 'slot') return child.name in slots ? [slots[child.name]] : [];
    return items(child);
  };
  const items = (c: Container): N[] => (c.kind === 'grid' ? c.cells : c.items).map(x => {
    const props = { [classProp]: `${sheet.className}-${k++}` };
    return h('div', props, ...inner(x.child));
  });
  return h('div', { [classProp]: sheet.className }, ...items(sheet.root));
}
