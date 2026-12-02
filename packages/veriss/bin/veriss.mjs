#!/usr/bin/env node
import {readComparison} from './comparison.mjs';

const usage = 'Usage: veriss diff <comparison.json> [--json]';
const show = (name, r) => {
  console.log(`${name}: ${r.status} (layout: ${r.before.status} → ${r.after.status})`);
  for (const change of r.changes) {
    const {minExact,maxExact,minInclusive,maxInclusive} = change.range;
    console.log(`  #${change.target} ${minInclusive ? '[' : '('}${minExact}, ${maxExact}${maxInclusive ? ']' : ')'} px: ${change.fields.join(', ')}; witness ${change.witness.width} px`);
    for (const check of change.witness.shortfalls.after)
      console.log(`    ${check.box} (${check.code}): requires ${check.required} px, available ${check.available} px, short by ${check.shortfall} px`);
  }
  for (const reason of r.reasons) console.log('  ' + reason);
  if (r.shots.length) console.log('  VRT: ' + r.shots.map(s => `${s.width}×${s.height}`).join(', '));
};
try {
  const [command, file, flag, ...rest] = process.argv.slice(2);
  if (command === '--help' || command === 'diff' && file === '--help') console.log(usage);
  else {
    if (command !== 'diff' || !file || (flag !== undefined && flag !== '--json') || rest.length) throw new Error(usage);
    const comparison = readComparison(file);
    const {report} = comparison, candidates = comparison.candidates.map(({name,report}) => ({name,report}));
    if (flag === '--json') console.log(JSON.stringify({report,candidates},null,2));
    else {
      show('base → head', report);
      for (const entry of candidates) show('base → ' + entry.name, entry.report);
    }
    process.exitCode = report.status === 'unknown' ? 2 : report.status === 'changed' ? 1 : 0;
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
