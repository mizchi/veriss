// veriss's predicted layout shift of one change against Chromium's measurement of it.
//   prediction:  {status: 'verified' | 'violated' | 'unknown', moved: [path], scoreBound: number | null}
//   measurement: {moved: [path], score: number, held?: boolean}   (moved: every element whose layout rectangle moved;
//                score: the sum of the layout-shift entries without recent input; held: false when the target lost :hover;
//                partialMoved: the moved set is a subset, read from LayoutShift sources, so it cannot show imprecision)
// Verdicts, worst first:
//   unstable   the change was not one hover: the box moved from under the pointer, which unhovered it (and maybe hovered it
//              again), so the shifts add up over several changes; compared with nothing
//   unsound    a box moved that was not predicted (where the analysis decided), or the score exceeds the bound
//   unknown    the analysis decided nothing for this change, and nothing it did predict is contradicted
//   imprecise  a predicted move did not happen
//   ok         the moved boxes are the predicted ones and the score is within the bound
// The bound is compared with a relative margin for the doubles both sides compute in.
export function compareShift(prediction, measurement) {
  if (measurement.held === false) return { verdict: 'unstable', unpredicted: [], unmeasured: [], scoreOver: null };
  const predicted = new Set(prediction.moved), measured = new Set(measurement.moved);
  const decided = prediction.status !== 'unknown';
  const unpredicted = decided ? [...measured].filter(path => !predicted.has(path)).sort() : [];
  const unmeasured = measurement.partialMoved ? [] : [...predicted].filter(path => !measured.has(path)).sort();
  const bound = prediction.scoreBound;
  const scoreOver = typeof bound === 'number' && measurement.score > bound + 1e-9 * (1 + bound) ? measurement.score - bound : null;
  const verdict = unpredicted.length || scoreOver !== null ? 'unsound' : !decided ? 'unknown' : unmeasured.length ? 'imprecise' : 'ok';
  return {verdict, unpredicted, unmeasured, scoreOver};
}
