import L1.Flex
/-!
# L1 nesting: an item may itself be an L1 container (docs/adr/0025-nested-l1.md)

Sizes flow down only. A container lays out its items from its own content size; an item that is a container lays out its
children in its content box (its border box less padding and border). Nothing a child holds feeds back into the item's
size, so the parent's boxes are the flat L1 layout whatever the children are (`layout_roots_grid`, `layout_roots_flex`).
That holds in the browsers only because L1 avoids every content-based size: tracks are `px` or `minmax(0, fr)`, a flex
item's `min-width` is written, and a nested item in a wrapping flex container has a written height (Main.lean rejects the
rest). e2e/layout-lean-nest.spec.mjs checks it against Chromium, Firefox and WebKit.

A nested flex container's height is the item's content height (a stretched item has a definite cross size: CSS Flexbox
§9.8, CSS Grid §6.6 / §11.3); a nested grid container needs no height (its rows are `px`).
-/
namespace L1

inductive Node where
  | leaf
  | grid (g : Grid) (kids : List Node)
  | flex (f : Flex) (kids : List Node)
deriving Inhabited

/-- A laid-out box and the boxes of its children. Positions are relative to the root container's content box. -/
inductive Tree where
  | node (box : Box) (kids : List Tree)
deriving Inhabited

def Tree.box : Tree → Box
  | .node b _ => b

/-- Move a laid-out subtree by `(dx, dy)`. A child's position is inside L1 only if its container's position is. -/
def Tree.shift (dx dy : Rat) (ok : Bool) : Tree → Tree
  | .node b kids => .node { b with x := b.x + dx, y := b.y + dy, ok := b.ok && ok } (kids.map (Tree.shift dx dy ok))

mutual
/-- The boxes of a node's items at content size `W` × `H`, each with its own children. -/
def Node.layout : Node → Rat → Rat → List Tree
  | .leaf, _, _ => []
  | .grid g kids, W, _ => Node.inside (g.layout W) (g.items.map (·.frame)) kids
  | .flex f kids, W, H => Node.inside ({ f with height := H }.layout W) (f.items.map (·.frame)) kids

/-- Item boxes with their frames and children: each child is laid out in its item's content box. An item with no child
(fewer children than items) is a leaf. -/
def Node.inside : List Box → List Frame → List Node → List Tree
  | [], _, _ => []
  | b :: bs, fr :: frs, k :: ks =>
    .node b ((Node.layout k (b.w - fr.pbX) (b.h - fr.pbY)).map
      (Tree.shift (b.x + fr.border.left + fr.padding.left) (b.y + fr.border.top + fr.padding.top) b.ok))
      :: Node.inside bs frs ks
  | bs, _, _ => bs.map (.node · [])
end

/-- The items' own boxes are the boxes `inside` was given, whatever the children are. -/
theorem inside_roots (bs : List Box) (frs : List Frame) (ks : List Node) : (Node.inside bs frs ks).map Tree.box = bs := by
  induction bs generalizing frs ks with
  | nil => simp [Node.inside]
  | cons b bs ih =>
    match frs, ks with
    | [], _ => simp [Node.inside, Tree.box, Function.comp_def]
    | _ :: _, [] => simp [Node.inside, Tree.box, Function.comp_def]
    | fr :: frs, k :: ks => simp [Node.inside, Tree.box, ih]

/-- Sizes flow down: a grid's item boxes are its flat L1 layout, whatever its children hold. -/
theorem layout_roots_grid (g : Grid) (kids : List Node) (W H : Rat) :
    (Node.layout (.grid g kids) W H).map Tree.box = g.layout W := by
  simp [Node.layout, inside_roots]

/-- Sizes flow down: a flex container's item boxes are its flat L1 layout at height `H`, whatever its children hold. -/
theorem layout_roots_flex (f : Flex) (kids : List Node) (W H : Rat) :
    (Node.layout (.flex f kids) W H).map Tree.box = { f with height := H }.layout W := by
  simp [Node.layout, inside_roots]

end L1
