import L1.Flex
/-!
# L1 nesting: an item may itself be an L1 container (docs/adr/0025-nested-l1.md, docs/adr/0027-auto-rows.md)

Widths flow down only. A container lays out its items from its own content size; an item that is a container lays out its
children in its content box (its border box less padding and border). That holds in the browsers only because L1 avoids
every content-based width: tracks are `px` or `minmax(0, fr)`, and a flex item's `min-width` is written.

Heights flow down too, except in a grid row written `auto` (CSS Grid §12.4–12.5: an auto track takes its items' max-content
contributions). Such a row is as tall as the tallest item placed in it alone: a written height, or the item's content
height plus padding and border, and its margins. The content height of a child does not depend on the width
(`Node.height`): a leaf's declared content, a grid's rows and gaps, a single-line flex row's tallest item. A wrapping flex
row has no such height (its lines follow the width), and an item spanning several rows one of which is auto has no single
contribution: both are `none`, and Main.lean refuses the configuration. So a parent's boxes depend on its children only
through their content heights (`layout_roots_grid_heights`), and not at all in a flex row (`layout_roots_flex`).
e2e/layout-lean-nest.spec.mjs checks it against Chromium, Firefox and WebKit.

A nested flex container's height is the item's content height (a stretched item has a definite cross size: CSS Flexbox
§9.8, CSS Grid §6.6 / §11.3). A grid with an auto row is written with `align-content: start`, so a definite height left
over does not stretch the auto rows (§12.3 "stretch auto tracks").
-/
namespace L1

inductive Node where
  | leaf
  /-- A leaf item holding content of a declared height (a block, a line of text). -/
  | content (h : Rat)
  /-- `auto[i]`: row i is `auto` (its `g.rows` length is not used). -/
  | grid (g : Grid) (auto : List Bool) (kids : List Node)
  | flex (f : Flex) (kids : List Node)
deriving Inhabited

/-- The height of rows and the gaps between them. -/
def rowsTotal (gap : Rat) : List Rat → Rat
  | [] => 0
  | r :: rs => r + sumBy (· + gap) rs

/-- The height a single-line flex row takes from its items: the largest outer hypothetical cross size (§9.4 step 8,
single-line), an auto-height item's being its content height `h` plus padding and border. -/
def flexCross (items : List FlexItem) (hs : List Rat) : Rat :=
  ((items.zip (hs ++ List.replicate items.length 0)).map fun (it, h) =>
    (match it.height with | none => h + it.frame.pbY | some v => it.frame.borderOf it.frame.pbY v) + it.frame.margin.vertical).foldl max 0

/-- A grid item's contribution to its row: its outer height, from its content height `h` when its height is auto. -/
def contribution (it : GridItem) (h : Rat) : Rat :=
  (match it.height with | none => h + it.frame.pbY | some v => it.frame.borderOf it.frame.pbY v) + it.frame.margin.vertical

/-- The rows with each auto row as tall as the largest contribution of the items placed in it alone (0 with none).
`none` if an item spans several rows one of which is auto. -/
def resolveRows (g : Grid) (auto : List Bool) (hs : List Rat) : Option (List Rat) :=
  let isAuto := fun (i : Nat) => auto.getD i false
  let placed := g.items.zip (hs ++ List.replicate g.items.length 0)
  let spansAuto := fun (it : GridItem) => (List.range (it.row.2 - it.row.1)).any fun d => isAuto (it.row.1 - 1 + d)
  if placed.any (fun (it, _) => it.row.2 - it.row.1 > 1 && spansAuto it) then none
  else some ((List.range g.rows.length).map fun i =>
    if isAuto i then (placed.filter (fun (it, _) => it.row.1 = i + 1)).foldl (fun m (it, h) => max m (contribution it h)) 0
    else g.rows.getD i 0)

mutual
/-- The content height of a node, which does not depend on the width; `none` where it does or is not defined. -/
def Node.height : Node → Option Rat
  | .leaf => some 0
  | .content h => some h
  | .grid g auto kids => (Node.heights kids).bind fun hs => (resolveRows g auto hs).map (rowsTotal g.rowGap)
  | .flex f kids => if f.wrap then none else (Node.heights kids).map (flexCross f.items)
/-- The content heights of a list of nodes, `none` if any is. -/
def Node.heights : List Node → Option (List Rat)
  | [] => some []
  | k :: ks => (Node.height k).bind fun h => (Node.heights ks).map (h :: ·)
end

/-- A grid with its auto rows resolved from its children's content heights (unchanged where that is `none`). -/
def Grid.resolved (g : Grid) (auto : List Bool) (kids : List Node) : Grid :=
  match (Node.heights kids).bind (resolveRows g auto) with
  | some rows => { g with rows }
  | none => g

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
  | .content _, _, _ => []
  | .grid g auto kids, W, _ => Node.inside ((g.resolved auto kids).layout W) (g.items.map (·.frame)) kids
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

/-- A grid's item boxes are its flat L1 layout with the auto rows resolved: the children count only through that. -/
theorem layout_roots_grid (g : Grid) (auto : List Bool) (kids : List Node) (W H : Rat) :
    (Node.layout (.grid g auto kids) W H).map Tree.box = (g.resolved auto kids).layout W := by
  simp [Node.layout, inside_roots]

/-- Children with the same content heights give a grid the same item boxes, whatever else they hold. -/
theorem layout_roots_grid_heights (g : Grid) (auto : List Bool) (kids kids' : List Node) (W H : Rat)
    (same : Node.heights kids = Node.heights kids') :
    (Node.layout (.grid g auto kids) W H).map Tree.box = (Node.layout (.grid g auto kids') W H).map Tree.box := by
  simp [layout_roots_grid, Grid.resolved, same]

theorem rows_range (rs : List Rat) : List.map (fun i => rs[i]?.getD 0) (List.range rs.length) = rs := by
  apply List.ext_getElem
  · simp
  · intro i h1 h2; simp [List.getElem?_eq_getElem (by simpa using h1)]

/-- Without auto rows a grid's item boxes are its flat L1 layout, whatever its children hold (sizes flow down, as before
auto rows). -/
theorem layout_roots_grid_fixed (g : Grid) (kids : List Node) (W H : Rat) :
    (Node.layout (.grid g [] kids) W H).map Tree.box = g.layout W := by
  rw [layout_roots_grid]
  cases h : Node.heights kids with
  | none => simp [Grid.resolved, h]
  | some hs => simp [Grid.resolved, h, resolveRows, rows_range]

/-- Sizes flow down: a flex container's item boxes are its flat L1 layout at height `H`, whatever its children hold. -/
theorem layout_roots_flex (f : Flex) (kids : List Node) (W H : Rat) :
    (Node.layout (.flex f kids) W H).map Tree.box = { f with height := H }.layout W := by
  simp [Node.layout, inside_roots]

end L1
