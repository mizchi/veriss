import L1
import Lean.Data.Json
/-! The L1 oracle: reads `[{"config": …, "W": …}, …]` (the configurations of models/layout/spec.mjs) on stdin and prints,
for each, the border boxes `[{"x": "n/d", "y": …, "w": …, "h": …, "ok": bool}]` (exact rationals), or
`{"outside": reason}` for a configuration outside L1. -/
open Lean L1

def rat (n : JsonNumber) : Rat := (n.mantissa : Rat) / ((10 ^ n.exponent : Nat) : Rat)
def ratStr (r : Rat) : String := s!"{r.num}/{r.den}"

def num (j : Json) (key : String) (default : Rat := 0) : Except String Rat :=
  match j.getObjVal? key with
  | .ok (.num n) => pure (rat n)
  | .ok .null => pure default
  | .ok (.str "auto") => throw s!"{key} auto"
  | .ok _ => throw s!"{key} is not a number"
  | .error _ => pure default
def optLen (j : Json) (key : String) : Except String (Option Rat) :=
  match j.getObjVal? key with
  | .ok (.num n) => pure (some (rat n))
  | .ok (.str "auto") | .ok .null | .error _ => pure none
  | .ok _ => throw s!"{key} is not a length"
/-- Browsers treat a negative flex-basis, min-width or max-width as invalid. -/
def nonneg (key : String) (r : Rat) : Except String Rat :=
  if r < 0 then throw s!"negative {key}" else pure r
/-- `max-width` has no `auto`: absent or null means none. -/
def maxLen (j : Json) (key : String) : Except String (Option Rat) :=
  match j.getObjVal? key with
  | .ok (.str _) => throw s!"{key} must be a length or none"
  | _ => do match ← optLen j key with | some r => some <$> nonneg key r | none => pure none
def str (j : Json) (key default : String) : String := (j.getObjValAs? String key).toOption.getD default
def arr (j : Json) (key : String) : Except String (Array Json) := j.getObjValAs? (Array Json) key

def align : String → Except String Align
  | "stretch" => pure .stretch | "start" | "flex-start" => pure .start | "center" => pure .center
  | "end" | "flex-end" => pure .end | other => throw s!"align {other}"
def justify : String → Except String Justify
  | "flex-start" | "start" | "normal" => pure .flexStart | "flex-end" | "end" => pure .flexEnd | "center" => pure .center
  | "space-between" => pure .spaceBetween | "space-around" => pure .spaceAround | "space-evenly" => pure .spaceEvenly
  | other => throw s!"justify-content {other}"
def lines (j : Json) (key : String) : Except String (Nat × Nat) := do
  let a ← j.getObjValAs? (Array Nat) key
  if h : a.size = 2 then pure (a[0], a[1]) else throw s!"{key} is not [a, b]"

def edges (j : Json) (key : String) : Except String Edges :=
  match j.getObjVal? key with
  | .error _ | .ok .null => pure {}
  | .ok v => do
    let xs ← (← v.getArr?).toList.mapM fun x => match x with
      | .num n => pure (rat n) | _ => throw s!"{key} is not a px length"
    match xs with
    | [t, r, b, l] =>
      if t < 0 || r < 0 || b < 0 || l < 0 then throw s!"negative {key}" else pure { top := t, right := r, bottom := b, left := l }
    | _ => throw s!"{key} is not [top, right, bottom, left]"

def frame (j : Json) : Except String Frame := do
  let sizing ← match str j "boxSizing" "content-box" with
    | "content-box" => pure BoxSizing.contentBox | "border-box" => pure .borderBox | o => throw s!"box-sizing {o}"
  pure { margin := ← edges j "margin", padding := ← edges j "padding", border := ← edges j "border", sizing }

/-- An `auto` size with a non-stretch self alignment is fit-content sized (CSS Box Alignment §6.1–6.2, CSS Grid §10.3–10.4),
which L1 does not measure; the Z3 reference rejects it the same way. -/
def autoNeedsStretch (axis : String) (size : Option Rat) (how : Align) : Except String Unit :=
  if size.isNone && how != .stretch then throw s!"{axis} auto with a non-stretch alignment sizes to content" else pure ()

def grid (c : Json) : Except String Grid := do
  let columns ← (← arr c "columns").toList.mapM fun t =>
    match t.getObjVal? "px", t.getObjVal? "fr" with
    | .ok (.num n), _ => pure (Track.px (rat n)) | _, .ok (.num n) => pure (Track.fr (rat n)) | _, _ => throw "a column"
  let rows ← (← arr c "rows").toList.mapM fun t => num t "px"
  let items ← (← arr c "items").toList.mapM fun it => do
    let width ← optLen it "width"
    let height ← optLen it "height"
    let justify ← align (str it "justify" "stretch")
    let align ← align (str it "align" "stretch")
    autoNeedsStretch "width" width justify
    autoNeedsStretch "height" height align
    pure { column := ← lines it "column", row := ← lines it "row", width, height, justify, align, frame := ← frame it : GridItem }
  pure { columns, rows, columnGap := ← num c "columnGap", rowGap := ← num c "rowGap", items }

def flex (c : Json) : Except String Flex := do
  let alignItems ← align (str c "alignItems" "stretch")
  let items ← (← arr c "items").toList.mapM fun it => do
    if (it.getObjVal? "text").isOk then throw "a text item (its width is an interval: the Z3 reference handles it)"
    let height ← optLen it "height"
    let itemAlign ← (match it.getObjValAs? String "align" with | .ok a => some <$> align a | .error _ => pure none)
    autoNeedsStretch "height" height (itemAlign.getD alignItems)
    pure { basis := ← nonneg "basis" (← num it "basis"), grow := ← num it "grow", shrink := ← num it "shrink" 1, min := ← nonneg "min" (← num it "min"), max := ← maxLen it "max",
           height, align := itemAlign, frame := ← frame it : FlexItem }
  let wrap ← match str c "wrap" "nowrap" with | "nowrap" => pure false | "wrap" => pure true | o => throw s!"flex-wrap {o}"
  let alignContent ← match str c "alignContent" "stretch" with
    | "stretch" | "normal" => pure AlignContent.stretch | "flex-start" | "start" => pure .flexStart | o => throw s!"align-content {o}"
  pure { height := ← num c "height", gap := ← num c "gap", justify := ← justify (str c "justify" "flex-start"),
         alignItems, wrap, alignContent, items }

/-- A configuration and the children of its items (`child` of an item, L1/Nest.lean). A nested container takes its
height from its item, so it must not give one. An auto-height item of a wrapping flex container sizes its line by its
content (§9.4 step 7), so a child there would feed its size back up: such an item needs a written height. -/
partial def node (c : Json) (nested : Bool) : Except String Node := do
  if nested && (c.getObjVal? "height").isOk then throw "a nested container's height is its item's"
  let items ← arr c "items"
  let kids ← items.toList.mapM fun it => match it.getObjVal? "child", it.getObjVal? "content" with
    | .ok _, .ok _ => throw "an item holds a child or content, not both"
    | .ok ch, _ => node ch true
    | _, .ok ct => do
      let h ← num ct "height"
      if h < 0 then throw "negative content height" else pure (Node.content h)
    | _, _ => pure Node.leaf
  if str c "display" "flex" == "grid" then
    -- A row `{"auto": true}` is sized by its items (Nest.lean); it needs every child's content height and no item spanning it
    -- with another row.
    let auto := (← arr c "rows").toList.map fun r => (r.getObjValAs? Bool "auto").toOption.getD false
    let g ← grid c
    if auto.any id && ((Node.heights kids).bind (resolveRows g auto)).isNone then
      throw "an auto row needs its items in it alone and every child's content height (a wrapping flex row has none)"
    return .grid g auto kids
  let f ← flex c
  let autoNested := (f.items.zip kids).any fun (it, k) => it.height.isNone && !(k matches .leaf)
  if f.wrap && autoNested then throw "a nested container in a wrapping flex container needs a height (its line is sized by content)"
  return .flex f kids

/-- The boxes of a laid-out tree in document order (an item, then its children). -/
partial def Tree.preorder : Tree → List Box
  | .node b kids => b :: (kids.map Tree.preorder).flatten

def run (case : Json) : Json :=
  let result : Except String (List Box) := do
    let c ← case.getObjVal? "config"
    let W ← match case.getObjVal? "W" with | .ok (.num n) => pure (rat n) | _ => throw "W"
    -- (A grid's height does not enter its layout: its rows give it, so `auto` is as good as none.)
    let H ← if str c "display" "flex" == "grid" then pure 0 else num c "height"
    let trees := (← node c false).layout W H
    pure (trees.map Tree.preorder).flatten
  match result with
  | .ok boxes => Json.arr (boxes.toArray.map fun b => Json.mkObj [("x", ratStr b.x), ("y", ratStr b.y), ("w", ratStr b.w), ("h", ratStr b.h), ("ok", b.ok)])
  | .error e => Json.mkObj [("outside", e)]

def main : IO Unit := do
  let input ← (← IO.getStdin).readToEnd
  match Json.parse input with
  | .error e => IO.eprintln s!"invalid JSON: {e}"; IO.Process.exit 1
  | .ok j =>
    let cases := (j.getArr?).toOption.getD #[]
    IO.println (Json.arr (cases.map run)).compress
