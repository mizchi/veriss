/-!
# The edges of an L1 item: margin, padding, border (CSS Box Model §3–5) and box-sizing (CSS Box Sizing §3.1)
-/
namespace L1

/-- Four edge widths (CSS Box Model §3 margin, §4 padding, §5 border): the same shape for all three. -/
structure Edges where
  top : Rat := 0
  right : Rat := 0
  bottom : Rat := 0
  left : Rat := 0
deriving Repr, Inhabited, BEq

/-- Left plus right edge (CSS Box Model §3–5). -/
def Edges.horizontal (e : Edges) : Rat := e.left + e.right
/-- Top plus bottom edge (CSS Box Model §3–5). -/
def Edges.vertical (e : Edges) : Rat := e.top + e.bottom

/-- `box-sizing` (CSS Box Sizing §3.1): whether a specified size is the content box or the border box. -/
inductive BoxSizing where
  | contentBox | borderBox
deriving Repr, Inhabited, BEq

/-- An item's margin, padding, border (CSS Box Model §3–5) and `box-sizing` (CSS Box Sizing §3.1). -/
structure Frame where
  margin : Edges := {}
  padding : Edges := {}
  border : Edges := {}
  sizing : BoxSizing := .contentBox
deriving Repr, Inhabited

/-- Padding plus border, horizontally (CSS Box Model §4–5). -/
def Frame.pbX (f : Frame) : Rat := f.padding.horizontal + f.border.horizontal
/-- Padding plus border, vertically (CSS Box Model §4–5). -/
def Frame.pbY (f : Frame) : Rat := f.padding.vertical + f.border.vertical

/-- CSS Box Sizing §3.1: the content size that a specified `width`/`height`/`flex-basis`/`min-*`/`max-*` value `v` means,
given padding + border `pb` on that axis. With `border-box` the content box is what padding and border leave, never
below 0. -/
def Frame.content (f : Frame) (pb v : Rat) : Rat :=
  match f.sizing with
  | .contentBox => v
  | .borderBox => max 0 (v - pb)

/-- The border-box size of a specified value (CSS Box Sizing §3.1): its content size plus padding and border. -/
def Frame.borderOf (f : Frame) (pb v : Rat) : Rat := f.content pb v + pb

end L1
