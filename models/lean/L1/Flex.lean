import L1.Grid
/-!
# L1 Flex (row; nowrap, or wrap with align-content stretch / flex-start): CSS Flexbox §9.7 "Resolving Flexible Lengths", as the algorithm

This is the freezing loop the specification gives, step by step, not the closed form of the Z3 reference
(models/layout/spec.mjs), so the two are independent definitions of the same sizes.
The loop works on content-box sizes and compares outer sizes (content + padding + border + margin), as §9.7 does.
-/
namespace L1

structure FlexItem where
  basis : Rat
  grow : Rat := 0
  shrink : Rat := 1
  min : Rat := 0
  max : Option Rat := none
  height : Option Rat := none
  align : Option Align := none
  frame : Frame := {}
deriving Repr, Inhabited

inductive Justify where
  | flexStart | flexEnd | center | spaceBetween | spaceAround | spaceEvenly
deriving Repr, Inhabited, BEq

/-- §8.4 align-content: the values in L1. -/
inductive AlignContent where
  | stretch | flexStart
deriving Repr, Inhabited, BEq

structure Flex where
  height : Rat
  gap : Rat := 0
  justify : Justify := .flexStart
  alignItems : Align := .stretch
  wrap : Bool := false
  alignContent : AlignContent := .stretch
  items : List FlexItem
deriving Repr, Inhabited

/-- One item during the loop: its target size and whether it is frozen. -/
structure Slot where
  item : FlexItem
  target : Rat
  frozen : Bool
deriving Repr, Inhabited

/-- §9.2 step 3: the flex base size, a content-box size (CSS Box Sizing §3.1 for a border-box `flex-basis`). -/
def FlexItem.base (it : FlexItem) : Rat := it.frame.content it.frame.pbX it.basis
/-- The used min main size, as a content-box size (§9.7 4.d, CSS Box Sizing §3.1). -/
def FlexItem.minC (it : FlexItem) : Rat := it.frame.content it.frame.pbX it.min
/-- The used max main size, as a content-box size (`none`: no max; §9.7 4.d, CSS Box Sizing §3.1). -/
def FlexItem.maxC (it : FlexItem) : Option Rat := it.max.map (it.frame.content it.frame.pbX)
/-- Clamp a content size by the used min and max; min wins over a smaller max (CSS 2.1 §10.4). -/
def FlexItem.clampC (it : FlexItem) (v : Rat) : Rat :=
  Max.max it.minC (match it.maxC with | none => v | some M => Min.min v M)
/-- Outer minus content on the main axis: padding, border and margins (§9.7 step 1, CSS Box Model §3–5). -/
def FlexItem.extra (it : FlexItem) : Rat := it.frame.pbX + it.frame.margin.horizontal

/-- §9.2 step 3: the hypothetical main size, the base clamped by the min and max (content-box). -/
def hypothetical (it : FlexItem) : Rat := it.clampC it.base

def absR (x : Rat) : Rat := if x < 0 then -x else x

/-- §9.7 4.c: an unfrozen item's target from the remaining free space (by grow factor, or by scaled shrink factor). -/
def distribute (growing : Bool) (remaining factorSum scaledSum : Rat) (s : Slot) : Slot :=
  if s.frozen then s
  else if growing then { s with target := s.item.base + (if factorSum = 0 then 0 else remaining * s.item.grow / factorSum) }
  else { s with target := s.item.base - (if scaledSum = 0 then 0 else absR remaining * (s.item.shrink * s.item.base) / scaledSum) }

/-- §9.7 4.d–e: clamp each unfrozen target by min and max. If the total violation is 0, freeze every item. If it is
positive, freeze the items the min moved up. If it is negative, freeze the items the max moved down. -/
def clampFreeze (violation : Rat) (s : Slot) : Slot :=
  if s.frozen then s else
  let c := s.item.clampC s.target
  if violation = 0 then { s with target := c, frozen := true }
  else if 0 < violation ∧ s.target < c then { s with target := c, frozen := true }
  else if violation < 0 ∧ c < s.target then { s with target := c, frozen := true }
  else s

theorem distribute_item (g : Bool) (r f c : Rat) (s : Slot) : (distribute g r f c s).item = s.item := by
  unfold distribute; split <;> (try split) <;> rfl
theorem clampFreeze_item (v : Rat) (s : Slot) : (clampFreeze v s).item = s.item := by
  unfold clampFreeze; split <;> (try split) <;> (try dsimp only) <;> (try split) <;> (try split) <;> rfl

/-- One round of §9.7 step 4 (b–e) on the unfrozen items. -/
def step (growing : Bool) (inner initialFree : Rat) (slots : List Slot) : List Slot :=
  let unfrozen := slots.filter (!·.frozen)
  let frozenSum := sumBy (fun s => s.target + s.item.extra) (slots.filter (·.frozen))
  let remaining0 := inner - frozenSum - sumBy (fun s => s.item.base + s.item.extra) unfrozen
  let factorSum := sumBy (fun s => if growing then s.item.grow else s.item.shrink) unfrozen
  -- §9.7 4.b: with factors summing below 1, at most that share of the initial free space.
  let remaining := if factorSum < 1 then
      (let share := initialFree * factorSum; if absR share < absR remaining0 then share else remaining0)
    else remaining0
  let scaledSum := sumBy (fun u => u.item.shrink * u.item.base) unfrozen
  let distributed := slots.map (distribute growing remaining factorSum scaledSum)
  let violation := sumBy (fun s => if s.frozen then 0 else s.item.clampC s.target - s.target) distributed
  distributed.map (clampFreeze violation)

/-- §9.7 step 4, repeated: distribute the remaining free space among the unfrozen items, clamp and freeze. `fuel`
bounds the rounds (each round freezes at least one item, so the length plus one is enough). -/
def resolveLoop (growing : Bool) (inner initialFree : Rat) : Nat → List Slot → List Slot
  | 0, slots => slots
  | fuel + 1, slots =>
    if slots.all (·.frozen) then slots else resolveLoop growing inner initialFree fuel (step growing inner initialFree slots)

/-- The content-box main sizes of the items in a line of inner main size `inner` (§9.7). -/
def resolve (inner : Rat) (items : List FlexItem) : List Rat :=
  -- Step 1: grow when the outer hypothetical sizes leave room.
  let growing := sumBy (fun it => hypothetical it + it.extra) items < inner
  -- Step 3: size inflexible items (factor 0, or a base the hypothetical size moves away from) at their hypothetical size.
  let slots := items.map fun it =>
    let factor := if growing then it.grow else it.shrink
    let inflexible := factor = 0 || (growing && it.base > hypothetical it) || (!growing && it.base < hypothetical it)
    { item := it, target := if inflexible then hypothetical it else it.base, frozen := inflexible : Slot }
  -- Step 4.a's initial free space, from outer sizes.
  let initialFree := inner - sumBy (fun s => (if s.frozen then s.target else s.item.base) + s.item.extra) slots
  (resolveLoop growing inner initialFree (items.length + 1) slots).map fun s => s.item.clampC s.target

/-- The outer hypothetical main size (§9.3 step 5 breaks lines by it). -/
def outerHyp (it : FlexItem) : Rat := hypothetical it + it.extra
/-- The outer hypothetical cross size (§9.4 step 7): an empty auto-height item is its padding + border. -/
def outerHypCross (it : FlexItem) : Rat :=
  (match it.height with | none => it.frame.pbY | some h => it.frame.borderOf it.frame.pbY h) + it.frame.margin.vertical

/-- §9.3 step 5: collect items into lines by their outer hypothetical main sizes, with `gap` between neighbours
(CSS Box Alignment §8.1: gaps take part in line breaking). A line takes at least one item. -/
def breakLines.go (inner gap : Rat) (line : List FlexItem) (used : Rat) : List FlexItem → List (List FlexItem)
  | [] => [line]
  | it :: rest =>
    if used + gap + outerHyp it ≤ inner then breakLines.go inner gap (line ++ [it]) (used + gap + outerHyp it) rest
    else line :: breakLines.go inner gap [it] (outerHyp it) rest

/-- §9.3 step 5: the flex lines of a multi-line container (none for no items). -/
def breakLines (inner gap : Rat) : List FlexItem → List (List FlexItem)
  | [] => []
  | it :: rest => breakLines.go inner gap [it] (outerHyp it) rest

/-- One flex line: §9.7 sizes, §9.5 justify-content, §9.6 cross-axis alignment within the line `y0`/`cross`. -/
def Flex.lineLayout (f : Flex) (W : Rat) (items : List FlexItem) (y0 cross : Rat) : List Box :=
  let n := items.length
  let inner := W - ((n : Rat) - 1) * f.gap
  let sizes := resolve inner items
  let outers := (items.zip sizes).map fun (it, c) => c + it.extra
  let L := inner - sumBy id outers
  let (lead, between, okMain) : Rat × Rat × Bool :=
    if L < 0 then (0, 0, f.justify == .flexStart || f.justify == .spaceBetween) else
    match f.justify with
    | .flexStart => (0, 0, true)
    | .flexEnd => (L, 0, true)
    | .center => (L / 2, 0, true)
    | .spaceBetween => (0, if n > 1 then L / ((n : Rat) - 1) else 0, true)
    | .spaceAround => (L / (2 * n), L / n, true)
    | .spaceEvenly => (L / (n + 1), L / (n + 1), true)
  let xs := (outers.foldl (fun (acc : List Rat × Rat) o => (acc.1 ++ [acc.2], acc.2 + o + f.gap + between)) ([], lead)).1
  (items.zip (xs.zip sizes)).map fun (it, x, c) =>
    let fr := it.frame
    let (y, h, okCross) := place y0 cross fr.margin.top fr.margin.bottom fr.pbY (it.height.map (fr.borderOf fr.pbY)) (it.align.getD f.alignItems)
    { x := x + fr.margin.left, y, w := c + fr.pbX, h, ok := okMain && okCross }

/-- A single-line container's line is the container's height (§9.4 step 8, single-line). A wrapping container's lines
are as tall as their tallest outer hypothetical cross size (§9.4 step 8, multi-line). align-content stretch shares the
remaining height equally (§8.4). On overflow, stretch behaves as flex-start (CSS Flexbox §8.4: stretch with negative
leftover space is identical to flex-start), so lines then stack from the top in both cases. `gap` is the column gap
only: lines stack with no row gap. -/
def Flex.layout (f : Flex) (W : Rat) : List Box :=
  if !f.wrap then f.lineLayout W f.items 0 f.height else
  let lines := breakLines W f.gap f.items
  let crosses := lines.map fun l => l.foldl (fun m it => max m (outerHypCross it)) 0
  let rest := f.height - sumBy id crosses
  let share := if f.alignContent == .stretch && 0 < rest then rest / lines.length else 0
  let sized := crosses.map (· + share)
  let starts := (sized.foldl (fun (acc : List Rat × Rat) c => (acc.1 ++ [acc.2], acc.2 + c)) ([], 0)).1
  ((lines.zip (starts.zip sized)).map fun (l, y0, c) => f.lineLayout W l y0 c).flatten

end L1
