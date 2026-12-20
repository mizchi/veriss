// L1 lowered to Yoga (yoga-layout, the layout engine of React Native) instead of CSS: docs/adr/0028-yoga-host.md.
//
// Yoga 3.2.1 has no grid, so only a flat flex row is lowered. Where Yoga is known to lay out a row unlike CSS, `outside`
// names the reason and the comparison is Unknown, not a pass: tests/lean-yoga.test.mjs measures each reason against the
// Lean oracle (models/lean) and shows that inside them the boxes are Lean's.
import Yoga, { Align, BoxSizing, Edge, FlexDirection, Gutter, Justify, Wrap } from 'yoga-layout';

const align = { 'flex-start': Align.FlexStart, 'flex-end': Align.FlexEnd, center: Align.Center, stretch: Align.Stretch };
const justify = { 'flex-start': Justify.FlexStart, 'flex-end': Justify.FlexEnd, center: Justify.Center,
  'space-between': Justify.SpaceBetween, 'space-around': Justify.SpaceAround, 'space-evenly': Justify.SpaceEvenly };
const edges = [Edge.Top, Edge.Right, Edge.Bottom, Edge.Left];
const pbX = it => (it.padding?.[1] ?? 0) + (it.padding?.[3] ?? 0) + (it.border?.[1] ?? 0) + (it.border?.[3] ?? 0);
const inner = (it, v) => it.boxSizing === 'border-box' ? Math.max(0, v - pbX(it)) : v;

// Yoga rounds every edge to the pixel grid unless the scale factor is 0; L1's boxes are exact rationals.
const config = Yoga.Config.create();
config.setPointScaleFactor(0);

/**
 * Why Yoga would lay a configuration out unlike CSS, or [] where it lays it out the same (at a width where no item is
 * clamped, see `clamped`). Measured in tests/lean-yoga.test.mjs.
 */
export function outside(c) {
  if (c.display === 'grid') return ['grid: Yoga 3.2.1 has no grid layout'];
  const out = [];
  // CSS multiplies the free space by the sum of the grow factors when it is below 1 (§9.7 step 4); Yoga does that even
  // when the items shrink, so a single item of grow 0.5 that should shrink to the container ends up at half of it.
  if (c.items.some(it => (it.grow ?? 0) > 0 && it.grow < 1)) out.push('grow: a flex-grow between 0 and 1');
  // CSS shrinks or grows an item from its flex basis and clamps it after (§9.7); Yoga starts from the clamped size.
  if (c.items.some(it => it.basis < (it.min ?? 0) || (it.max !== undefined && it.basis > it.max))) out.push('basis: a flex-basis outside the min-width and max-width');
  // In a wrapping row Yoga leaves an item's top and bottom margins out of the line's height and of align-self: center.
  if (c.wrap === 'wrap' && c.items.some(it => it.margin?.[0] || it.margin?.[2])) out.push('margin: a top or bottom margin in a wrapping row');
  return out;
}

/**
 * Whether an item of a laid-out row (boxes with numbers `w`) is clamped: its inner width 0, or the box box-sizing names
 * at its min-width or max-width. CSS then freezes it and lays the others out again (§9.7 step 4), which Yoga does in
 * fewer passes: a row with one is Unknown.
 */
export function clamped(c, boxes) {
  const near = (a, b) => Math.abs(a - b) < 1e-9;
  return c.items.some((it, k) => {
    const w = boxes[k].w, sized = it.boxSizing === 'border-box' ? w : w - pbX(it);
    return near(w - pbX(it), 0) || near(sized, it.min ?? 0) || (it.max !== undefined && near(sized, it.max));
  });
}

/** The border boxes `[x, y, w, h]` Yoga gives the items of a flex row of content width `W`. */
export function layout(c, W, { compensate = true } = {}) {
  const root = Yoga.Node.create(config);
  try {
    root.setFlexDirection(FlexDirection.Row);
    root.setFlexWrap(c.wrap === 'wrap' ? Wrap.Wrap : Wrap.NoWrap);
    root.setWidth(W);
    root.setHeight(c.height);
    root.setGap(Gutter.Column, c.gap ?? 0);
    root.setJustifyContent(justify[c.justify ?? 'flex-start']);
    root.setAlignItems(align[c.alignItems ?? 'stretch']);
    // Yoga's default is flex-start; CSS's normal behaves as stretch.
    root.setAlignContent(align[c.alignContent ?? 'stretch']);
    c.items.forEach((it, k) => {
      const n = Yoga.Node.create(config);
      n.setBoxSizing(it.boxSizing === 'border-box' ? BoxSizing.BorderBox : BoxSizing.ContentBox);
      n.setFlexGrow(it.grow ?? 0);
      // CSS weighs shrinking by the inner flex basis (§9.7 "scaled flex shrink factor"), Yoga by the border-box one.
      // Scaling the factor by inner / border-box gives Yoga CSS's weights; Yoga's default shrink is 0, so it is always set.
      const base = inner(it, it.basis), outer = base + pbX(it), shrink = it.shrink ?? 1;
      n.setFlexShrink(!compensate ? shrink : outer === 0 ? 0 : shrink * base / outer);
      n.setFlexBasis(it.basis);
      n.setMinWidth(it.min ?? 0);
      if (it.max !== undefined) n.setMaxWidth(it.max);
      if (it.height !== undefined && it.height !== 'auto') n.setHeight(it.height);
      if (it.align) n.setAlignSelf(align[it.align]);
      edges.forEach((e, i) => {
        n.setMargin(e, it.margin?.[i] ?? 0);
        n.setPadding(e, it.padding?.[i] ?? 0);
        n.setBorder(e, it.border?.[i] ?? 0);
      });
      root.insertChild(n, k);
    });
    root.calculateLayout(W, c.height);
    return c.items.map((_, k) => {
      const l = root.getChild(k).getComputedLayout();
      return [l.left, l.top, l.width, l.height];
    });
  } finally {
    root.freeRecursive();
  }
}
