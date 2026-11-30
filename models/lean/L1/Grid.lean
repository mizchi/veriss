import L1.Edges
/-!
# L1 Grid (docs/adr/0018-coordinate-subset.md)

Columns are `px` lengths or `minmax(0, <n>fr)`; rows are `px`. The free space `F = W − Σ px − (n − 1) gap` (never below 0)
is shared by the fr columns: in proportion to their factors when the factors sum to 1 or more, each taking `fr × F`
otherwise (CSS Grid §12.7.1).
-/
namespace L1

inductive Track where
  | px (size : Rat)
  | fr (factor : Rat)
deriving Repr, Inhabited

def Track.fixed : Track → Rat
  | .px s => s
  | .fr _ => 0

def Track.factor : Track → Rat
  | .px _ => 0
  | .fr f => f

def sumBy (f : α → Rat) : List α → Rat
  | [] => 0
  | x :: xs => f x + sumBy f xs

/-- The free space the fr columns share, never below 0. -/
def freeSpace (W gap : Rat) (cols : List Track) : Rat :=
  max 0 (W - sumBy Track.fixed cols - (cols.length - 1 : Int) * gap)

/-- The size one fr unit takes. -/
def frUnit (W gap : Rat) (cols : List Track) : Rat :=
  let free := freeSpace W gap cols
  let total := sumBy Track.factor cols
  if 1 ≤ total then free / total else free

def Track.size (unit : Rat) : Track → Rat
  | .px s => s
  | .fr f => f * unit

/-- The column sizes at container width `W`. -/
def columns (W gap : Rat) (cols : List Track) : List Rat :=
  cols.map (Track.size (frUnit W gap cols))

/-- The start of each track: the sizes and gaps before it. -/
def starts (gap : Rat) : List Rat → List Rat
  | [] => []
  | sizes => (sizes.foldl (fun (acc : List Rat × Rat) s => (acc.1 ++ [acc.2], acc.2 + s + gap)) ([], 0)).1

end L1

namespace L1

inductive Align where
  | stretch | start | center | «end»
deriving Repr, Inhabited, BEq

structure GridItem where
  column : Nat × Nat   -- lines a / b (1-based, a < b)
  row : Nat × Nat
  width : Option Rat   -- none: auto
  height : Option Rat
  justify : Align := .stretch
  align : Align := .stretch
  frame : Frame := {}
deriving Repr, Inhabited

structure Grid where
  columns : List Track
  rows : List Rat
  columnGap : Rat := 0
  rowGap : Rat := 0
  items : List GridItem
deriving Repr, Inhabited

/-- A border box, and whether its position is inside L1 (an overflowing center / end alignment is not). -/
structure Box where
  x : Rat
  y : Rat
  w : Rat
  h : Rat
  ok : Bool
deriving Repr, Inhabited, BEq

/-- The start and the size of the area between lines a and b (1-based) of tracks `sizes` with `gap`. -/
def area (gap : Rat) (sizes : List Rat) (a b : Nat) : Rat × Rat :=
  let st := starts gap sizes
  let s := st.getD (a - 1) 0
  (s, st.getD (b - 2) 0 + sizes.getD (b - 2) 0 - s)

/-- Self alignment on one axis (CSS Box Alignment §6.1 justify-self, §6.2 align-self; CSS Grid §10.3–10.4): the border box's offset and size in the area
`start`/`areaSize`, with margins `m0`/`m1` and padding + border `pb`, and whether the position is inside L1. `auto`
stretches the margin box to the area, and the border box never goes below padding + border. A specified size is
placed by its margin box. `auto` with an alignment other than stretch is outside L1 (it is sized to content);
Main.lean rejects it. center / end of a margin box larger than the area are outside L1 (not measured yet). -/
def place (start areaSize m0 m1 pb : Rat) (border : Option Rat) (how : Align) : Rat × Rat × Bool :=
  match border, how with
  | none, _ => (start + m0, max pb (areaSize - m0 - m1), true)
  | some s, .center => (start + m0 + (areaSize - (m0 + s + m1)) / 2, s, decide (m0 + s + m1 ≤ areaSize))
  | some s, .end => (start + areaSize - m1 - s, s, decide (m0 + s + m1 ≤ areaSize))
  | some s, _ => (start + m0, s, true)

def Grid.layout (g : Grid) (W : Rat) : List Box :=
  let cols := L1.columns W g.columnGap g.columns
  g.items.map fun it =>
    let f := it.frame
    let (ax, aw) := area g.columnGap cols it.column.1 it.column.2
    let (ay, ah) := area g.rowGap g.rows it.row.1 it.row.2
    let (x, w, okx) := place ax aw f.margin.left f.margin.right f.pbX (it.width.map (f.borderOf f.pbX)) it.justify
    let (y, h, oky) := place ay ah f.margin.top f.margin.bottom f.pbY (it.height.map (f.borderOf f.pbY)) it.align
    { x, y, w, h, ok := okx && oky }

end L1
