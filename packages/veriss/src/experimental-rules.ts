// experimental_rules — EXPERIMENTAL, UNSTABLE: its shape may change or go away in any release.
// The caller turns rules off by code ({E_SOME_RULE: 'off'}). A finding of a rule that is off is not dropped: it moves to
// report.suppressed (with the list it came from), and the status is decided without it. Only error (E_) and warning (W_)
// codes: an Unknown (U_) or an assumption turned off would make "not checked" read as "passed".
import {reportStatus} from './layout/engine.ts';

const lists = [['diagnostics'], ['layoutWarnings'], ['accessibility', 'warnings'], ['accessibility', 'notes'], ['integrity', 'warnings']];

export function experimentalRules(rules: Record<string, "off"> | undefined): Set<string> | undefined {
  const invalid = () => { throw new TypeError("Invalid experimental_rules option: {E_OR_W_CODE: 'off'} (unstable)"); };
  if (rules === undefined) return undefined;
  if (!rules || typeof rules !== 'object' || Array.isArray(rules)) invalid();
  const entries = Object.entries(rules);
  if (entries.length > 1024 || entries.some(([code, level]) => !/^[EW]_[A-Z0-9_]{1,96}$/.test(code) || level !== 'off')) invalid();
  return new Set(entries.map(([code]) => code));
}

export function applyExperimentalRules(report: any, off: Set<string> | undefined): any {
  if (!off?.size) return report;
  const suppressed = [];
  for (const path of lists) {
    const owner = path.length === 1 ? report : report[path[0]];
    const key = path.at(-1);
    if (!owner || !Array.isArray(owner[key!])) continue;
    const keep = [];
    for (const row of owner[key!]) (off.has(row.code) ? suppressed.push({...row, from: path.join('.')}) : keep.push(row));
    owner[key!] = keep;
  }
  report.suppressed = suppressed;
  report.status = reportStatus(report.diagnostics);
  report.ok = report.status === 'verified';
  return report;
}
