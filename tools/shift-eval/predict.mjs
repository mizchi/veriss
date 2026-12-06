// veriss's prediction for one case: the boxes hovering the target moves and the bound of the shift's score, at the case's
// one viewport size. The target is named by its box path (P = html, then element children, head left out).
import { analyzeHTML } from '../../packages/veriss/src/html.mjs';

export function predictShift(c, targetPath) {
  const report = analyzeHTML(c.html, { name: 'P', css: c.css, viewport: { min: c.width, max: c.width, height: { min: c.height, max: c.height } } });
  const shifts = report.diagnostics.filter(d => d.code === 'E_LAYOUT_HOVER_SHIFT' && d.hoveredPath === targetPath);
  const bounds = shifts.map(d => d.scoreBound).filter(b => typeof b === 'number');
  return {
    // A decided violation of a declaration rule (an unsized image) makes a report violated with its Unknowns kept: the
    // comparison needs to know that something was left undecided.
    status: report.diagnostics.some(d => d.severity === 'unknown') ? 'unknown' : report.status,
    moved: [...new Set(shifts.map(d => d.path))],
    scoreBound: bounds.length ? Math.max(...bounds) : null,
    unknown: report.diagnostics.filter(d => d.severity === 'unknown').map(d => `${d.code} ${d.message}`.slice(0, 200)).slice(0, 3),
  };
}

// veriss's prediction for an animation case: the boxes E_LAYOUT_ANIMATION_SHIFT reports for the animated box and the
// bound of Chromium's CLS of them (scoreBound.window, the largest session window).
export function predictAnimation(c, targetPath) {
  const report = analyzeHTML(c.html, { name: 'P', css: c.css, viewport: { min: c.width, max: c.width, height: { min: c.height, max: c.height } } });
  const shifts = report.diagnostics.filter(d => d.code === 'E_LAYOUT_ANIMATION_SHIFT' && d.animatedPath === targetPath);
  const bounds = shifts.map(d => d.scoreBound?.window).filter(b => typeof b === 'number');
  return {
    status: report.diagnostics.some(d => d.severity === 'unknown') ? 'unknown' : report.status,
    moved: [...new Set(shifts.map(d => d.path))],
    scoreBound: bounds.length ? Math.max(...bounds) : null,
    bound: shifts.find(d => d.scoreBound)?.scoreBound ?? null,
    unknown: report.diagnostics.filter(d => d.severity === 'unknown').map(d => `${d.code} ${d.message}`.slice(0, 200)).slice(0, 3),
  };
}
