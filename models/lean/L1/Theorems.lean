import L1.Grid
import L1.Flex
/-! Properties of the L1 definitions, proved (no `sorry`). -/
namespace L1

theorem freeSpace_nonneg (W gap : Rat) (cols : List Track) : 0 ≤ freeSpace W gap cols := by
  unfold freeSpace; grind

theorem frUnit_nonneg (W gap : Rat) (cols : List Track) : 0 ≤ frUnit W gap cols := by
  have h := freeSpace_nonneg W gap cols
  simp only [frUnit]
  split
  · next total =>
    have hb0 : (0 : Rat) < sumBy Track.factor cols := by grind
    rw [Rat.div_def]
    exact Rat.mul_nonneg h (by have := Rat.inv_pos.mpr hb0; grind)
  · exact h

/-- The sizes sum to the fixed sizes plus one unit per fr factor. -/
theorem sum_sizes (u : Rat) (cols : List Track) :
    sumBy id (cols.map (Track.size u)) = sumBy Track.fixed cols + u * sumBy Track.factor cols := by
  induction cols with
  | nil => simp only [sumBy, List.map]; grind
  | cons t ts ih =>
    cases t <;> simp only [sumBy, List.map, Track.size, Track.fixed, Track.factor, id, ih] <;> grind

/-- With room for the fixed tracks and factors summing to 1 or more, the tracks and gaps fill the width exactly. -/
theorem columns_fill (W gap : Rat) (cols : List Track)
    (room : 0 ≤ W - sumBy Track.fixed cols - (cols.length - 1 : Int) * gap) (factors : 1 ≤ sumBy Track.factor cols) :
    sumBy id (columns W gap cols) + (cols.length - 1 : Int) * gap = W := by
  unfold columns
  rw [sum_sizes]
  have hpos : sumBy Track.factor cols ≠ 0 := by grind
  have hfree : freeSpace W gap cols = W - sumBy Track.fixed cols - (cols.length - 1 : Int) * gap := by
    unfold freeSpace; grind
  have hunit : frUnit W gap cols = freeSpace W gap cols / sumBy Track.factor cols := by
    simp only [frUnit]; rw [ite_eq_left factors]
  rw [hunit, hfree, Rat.div_mul_cancel hpos]
  grind

/-- The freezing loop keeps each item where it was (it only changes targets and frozen flags). -/
theorem resolveLoop_items (growing : Bool) (inner free : Rat) (fuel : Nat) (slots : List Slot) :
    (resolveLoop growing inner free fuel slots).map (·.item) = slots.map (·.item) := by
  induction fuel generalizing slots with
  | zero => simp only [resolveLoop]
  | succ n ih =>
    simp only [resolveLoop]
    split
    · rfl
    · rw [ih]; simp only [step, List.map_map, Function.comp_def, clampFreeze_item, distribute_item]

/-- The items as `resolve` starts them: the loop's slots carry the items in order. -/
theorem resolve_slots_items (inner : Rat) (items : List FlexItem) (growing : Bool) (f : FlexItem → Slot) (hf : ∀ it, (f it).item = it) (free : Rat) (fuel : Nat) :
    (resolveLoop growing inner free fuel (items.map f)).map (·.item) = items := by
  rw [resolveLoop_items]; simp only [List.map_map, Function.comp_def, hf, List.map_id']

/-- Every size is within the item's min and max (content sizes); where min > max, the size is the min. -/
theorem resolve_within (inner : Rat) (items : List FlexItem) :
    ∀ p ∈ (resolve inner items).zip items,
      p.2.minC ≤ p.1 ∧ (∀ M, p.2.maxC = some M → p.2.minC ≤ M → p.1 ≤ M) ∧
      (∀ M, p.2.maxC = some M → M < p.2.minC → p.1 = p.2.minC) := by
  unfold resolve
  simp only
  generalize hs : resolveLoop _ _ _ _ _ = slots
  have hitems : slots.map (·.item) = items := by
    rw [← hs]; exact resolve_slots_items inner items _ _ (fun _ => rfl) _ _
  subst hitems
  intro p hp
  rw [List.zip_map', List.mem_map] at hp
  obtain ⟨s, _, rfl⟩ := hp
  unfold FlexItem.clampC
  cases h : s.item.maxC with
  | none => simp only; grind
  | some M' => simp only; grind

/-- A stretched (auto) box never goes below its padding + border. -/
theorem place_auto_ge_pb (start A m0 m1 pb : Rat) (how : Align) : pb ≤ (place start A m0 m1 pb none how).2.1 := by
  simp only [place]; grind

/-- With room for padding, border and margins, a stretched box's margin box is exactly its area. -/
theorem place_auto_fills (start A m0 m1 pb : Rat) (how : Align) (room : pb + m0 + m1 ≤ A) :
    (place start A m0 m1 pb none how).1 = start + m0 ∧ m0 + (place start A m0 m1 pb none how).2.1 + m1 = A := by
  simp only [place]; grind

/-! ## §9.7 termination: the freezing loop freezes every item within `length + 1` rounds -/

/-- The number of frozen items: the measure that grows in every round of the §9.7 loop. -/
def frozenCount (slots : List Slot) : Nat := (slots.filter (·.frozen)).length

theorem frozenCount_le_length (slots : List Slot) : frozenCount slots ≤ slots.length :=
  List.length_filter_le _ _

/-- With an unfrozen slot, fewer slots are frozen than there are slots. -/
theorem frozenCount_lt_length (slots : List Slot) (h : slots.all (·.frozen) = false) :
    frozenCount slots < slots.length := by
  induction slots with
  | nil => simp at h
  | cons s ss ih =>
    have hle := frozenCount_le_length ss
    cases hs : s.frozen
    · simp only [frozenCount, List.filter_cons, hs] at hle ⊢; grind
    · simp only [List.all_cons, hs, Bool.true_and] at h
      have := ih h
      simp only [frozenCount, List.filter_cons, hs] at this ⊢; grind

/-- A map that keeps each slot's frozen flag keeps the count. -/
theorem frozenCount_map_eq (f : Slot → Slot) (hf : ∀ s, (f s).frozen = s.frozen) (slots : List Slot) :
    frozenCount (slots.map f) = frozenCount slots := by
  induction slots with
  | nil => rfl
  | cons s ss ih =>
    simp only [frozenCount, List.map_cons, List.filter_cons, hf] at ih ⊢
    split <;> grind

/-- A map that keeps frozen slots frozen never lowers the count. -/
theorem frozenCount_map_le (f : Slot → Slot) (hf : ∀ s, s.frozen = true → (f s).frozen = true) (slots : List Slot) :
    frozenCount slots ≤ frozenCount (slots.map f) := by
  induction slots with
  | nil => exact Nat.le_refl _
  | cons s ss ih =>
    simp only [frozenCount, List.map_cons, List.filter_cons] at ih ⊢
    cases hs : s.frozen
    · split <;> grind
    · simp only [hf s hs, ite_true, List.length_cons]; grind

/-- If, in addition, the map freezes some unfrozen slot, the count rises. -/
theorem frozenCount_map_lt (f : Slot → Slot) (hf : ∀ s, s.frozen = true → (f s).frozen = true) (slots : List Slot)
    (x : Slot) (hx : x ∈ slots) (hxu : x.frozen = false) (hfx : (f x).frozen = true) :
    frozenCount slots < frozenCount (slots.map f) := by
  induction slots with
  | nil => simp at hx
  | cons s ss ih =>
    have hle := frozenCount_map_le f hf ss
    simp only [frozenCount, List.map_cons, List.filter_cons] at ih hle ⊢
    rcases List.mem_cons.mp hx with rfl | hx'
    · simp only [hxu, hfx, ite_true, List.length_cons]; grind
    · have := ih hx'
      cases hs : s.frozen
      · split <;> grind
      · simp only [hf s hs, ite_true, List.length_cons]; grind

theorem distribute_frozen (g : Bool) (r f c : Rat) (s : Slot) : (distribute g r f c s).frozen = s.frozen := by
  unfold distribute; split <;> (try split) <;> rfl

theorem clampFreeze_keeps_frozen (v : Rat) (s : Slot) (h : s.frozen = true) : (clampFreeze v s).frozen = true := by
  simp only [clampFreeze, h, ite_true]

theorem step_length (g : Bool) (inner free : Rat) (slots : List Slot) : (step g inner free slots).length = slots.length := by
  simp only [step, List.length_map]

/-- A frozen slot stays frozen (distribute and clampFreeze leave frozen slots alone). -/
theorem step_keeps_frozen (g : Bool) (inner free : Rat) (slots : List Slot) :
    frozenCount slots ≤ frozenCount (step g inner free slots) := by
  simp only [step]
  generalize sumBy _ _ = v
  rw [List.map_map]
  exact frozenCount_map_le _ (fun s hs => by
    simp only [Function.comp_def]; exact clampFreeze_keeps_frozen _ _ (by rw [distribute_frozen]; exact hs)) _

theorem sumBy_pos_exists (f : α → Rat) (xs : List α) (h : 0 < sumBy f xs) : ∃ x ∈ xs, 0 < f x := by
  induction xs with
  | nil => simp only [sumBy] at h; grind
  | cons y ys ih =>
    simp only [sumBy] at h
    by_cases hy : 0 < f y
    · exact ⟨y, List.mem_cons_self, hy⟩
    · obtain ⟨x, hx, hfx⟩ := ih (by grind)
      exact ⟨x, List.mem_cons_of_mem _ hx, hfx⟩

theorem sumBy_neg_exists (f : α → Rat) (xs : List α) (h : sumBy f xs < 0) : ∃ x ∈ xs, f x < 0 := by
  induction xs with
  | nil => simp only [sumBy] at h; grind
  | cons y ys ih =>
    simp only [sumBy] at h
    by_cases hy : f y < 0
    · exact ⟨y, List.mem_cons_self, hy⟩
    · obtain ⟨x, hx, hfx⟩ := ih (by grind)
      exact ⟨x, List.mem_cons_of_mem _ hx, hfx⟩

/-- A round that starts with an unfrozen slot freezes at least one more. -/
theorem step_progress (g : Bool) (inner free : Rat) (slots : List Slot) (h : slots.all (·.frozen) = false) :
    frozenCount slots < frozenCount (step g inner free slots) := by
  simp only [step]
  generalize hD : distribute g _ _ _ = D
  have hDf : ∀ s, (D s).frozen = s.frozen := fun s => by rw [← hD]; exact distribute_frozen ..
  generalize hv : sumBy (fun s => if s.frozen then 0 else s.item.clampC s.target - s.target) (slots.map D) = v
  rw [← frozenCount_map_eq D hDf slots]
  suffices hex : ∃ x ∈ slots.map D, x.frozen = false ∧ (clampFreeze v x).frozen = true by
    obtain ⟨x, hx, hxu, hfx⟩ := hex
    exact frozenCount_map_lt _ (clampFreeze_keeps_frozen v) _ x hx hxu hfx
  -- A slot with a violation of the same sign as the total.
  have hviol : (0 < v → ∃ x ∈ slots.map D, x.frozen = false ∧ x.target < x.item.clampC x.target) ∧
      (v < 0 → ∃ x ∈ slots.map D, x.frozen = false ∧ x.item.clampC x.target < x.target) := by
    constructor
    · intro hpos
      obtain ⟨x, hx, hfx⟩ := sumBy_pos_exists _ _ (hv ▸ hpos)
      cases hxf : x.frozen <;> simp only [hxf] at hfx
      · exact ⟨x, hx, hxf, by grind⟩
      · grind
    · intro hneg
      obtain ⟨x, hx, hfx⟩ := sumBy_neg_exists _ _ (hv ▸ hneg)
      cases hxf : x.frozen <;> simp only [hxf] at hfx
      · exact ⟨x, hx, hxf, by grind⟩
      · grind
  by_cases h0 : v = 0
  · obtain ⟨s, hs, hsu⟩ := List.all_eq_false.mp h
    refine ⟨D s, List.mem_map_of_mem hs, by rw [hDf]; simpa using hsu, ?_⟩
    have : (D s).frozen = false := by rw [hDf]; simpa using hsu
    simp only [clampFreeze, this, h0]; rfl
  · rcases (by grind : v < 0 ∨ 0 < v) with hneg | hpos
    · obtain ⟨x, hx, hxu, hlt⟩ := hviol.2 hneg
      refine ⟨x, hx, hxu, ?_⟩
      simp only [clampFreeze, hxu, h0, hneg, hlt]; grind
    · obtain ⟨x, hx, hxu, hlt⟩ := hviol.1 hpos
      refine ⟨x, hx, hxu, ?_⟩
      simp only [clampFreeze, hxu, h0, hpos, hlt]; grind

/-- §9.7's loop ends with every item frozen: each round freezes at least one more item, so `length + 1` rounds (the
fuel `resolve` gives) are enough. -/
theorem resolveLoop_all_frozen (growing : Bool) (inner free : Rat) (slots : List Slot) :
    (resolveLoop growing inner free (slots.length + 1) slots).all (·.frozen) = true := by
  have key : ∀ k (slots : List Slot), slots.length - frozenCount slots ≤ k →
      (resolveLoop growing inner free (k + 1) slots).all (·.frozen) = true := by
    intro k
    induction k with
    | zero =>
      intro slots hk
      simp only [resolveLoop]
      cases hall : slots.all (·.frozen)
      · have := frozenCount_lt_length slots hall; omega
      · simp only [ite_true, hall]
    | succ n ih =>
      intro slots hk
      rw [resolveLoop]
      cases hall : slots.all (·.frozen)
      · simp only [Bool.false_eq_true, ite_false]
        apply ih
        have := step_progress growing inner free slots hall
        have := frozenCount_le_length slots
        rw [step_length]; omega
      · simp only [ite_true, hall]
  exact key _ _ (Nat.sub_le _ _)

theorem sumBy_append (f : α → Rat) (xs ys : List α) : sumBy f (xs ++ ys) = sumBy f xs + sumBy f ys := by
  induction xs with
  | nil => simp only [sumBy, List.nil_append]; grind
  | cons x xs ih => simp only [sumBy, List.cons_append, ih]; grind

theorem breakLines_go_flatten (inner gap : Rat) (rest line : List FlexItem) (used : Rat) :
    (breakLines.go inner gap line used rest).flatten = line ++ rest := by
  induction rest generalizing line used with
  | nil => simp [breakLines.go]
  | cons it rest ih => simp only [breakLines.go]; split <;> simp [ih]

/-- Breaking into lines neither reorders nor drops items. -/
theorem breakLines_flatten (inner gap : Rat) (items : List FlexItem) : (breakLines inner gap items).flatten = items := by
  cases items with
  | nil => rfl
  | cons it rest => simp [breakLines, breakLines_go_flatten]

/-- The line-breaking invariant: a nonempty line whose `used` is its outer hypothetical sizes plus gaps, within the
container once it holds two items, yields only lines with the same property. -/
theorem breakLines_go_fit (inner gap : Rat) (rest line : List FlexItem) (used : Rat) (hne : line ≠ [])
    (hused : used = sumBy outerHyp line + ((line.length : Rat) - 1) * gap) (hfit : 2 ≤ line.length → used ≤ inner) :
    ∀ l ∈ breakLines.go inner gap line used rest,
      l ≠ [] ∧ (2 ≤ l.length → sumBy outerHyp l + ((l.length : Rat) - 1) * gap ≤ inner) := by
  induction rest generalizing line used with
  | nil =>
    intro l hl
    simp only [breakLines.go, List.mem_singleton] at hl
    subst hl; exact ⟨hne, fun h => hused ▸ hfit h⟩
  | cons it rest ih =>
    simp only [breakLines.go]
    split
    · next hle =>
      apply ih (line ++ [it]) _ (by simp)
      · simp only [sumBy_append, sumBy, List.length_append, List.length_singleton]; push_cast; grind
      · intro _; exact hle
    · intro l hl
      simp only [List.mem_cons] at hl
      rcases hl with rfl | hl
      · exact ⟨hne, fun h => hused ▸ hfit h⟩
      · exact ih [it] _ (by simp) (by simp only [sumBy, List.length_singleton]; grind) (by simp) l hl

/-- In every line, the items after the first fit: outer hypothetical sizes and gaps stay within the container. -/
theorem breakLines_fit (inner gap : Rat) (items : List FlexItem) :
    ∀ l ∈ breakLines inner gap items, l ≠ [] ∧ (2 ≤ l.length → sumBy outerHyp l + ((l.length : Rat) - 1) * gap ≤ inner) := by
  cases items with
  | nil => simp [breakLines]
  | cons it rest => exact breakLines_go_fit inner gap rest [it] _ (by simp) (by simp only [sumBy, List.length_singleton]; grind) (by simp)

end L1
