// The Lean L1 oracle (models/lean, executable `l1`) from Node: builds it with lake and runs it on configurations.
// Skips only where Lean is not installed; a build error is an error, not a skip. L1_ORACLE=<executable> runs another
// oracle (a deliberately broken one, to show a comparison is not vacuous) without building. L1_REQUIRE=1 (ci.yml's lean
// job) makes a missing Lean an error, so a job meant to compare with Lean cannot pass by skipping every comparison.
import {spawnSync} from 'node:child_process';
import {homedir} from 'node:os';
import {join} from 'node:path';
import { fileURLToPath } from 'node:url';

const project = fileURLToPath(new URL('./', import.meta.url));
const env = {...process.env, PATH: `${join(homedir(), '.elan/bin')}:${process.env.PATH}`};
let state;
export function leanOracle() {
  if (state) return state;
  const override = process.env.L1_ORACLE;
  let skip = false, buildError = null;
  if (!override) {
    // In the project directory, so lean-toolchain picks the toolchain (elan may have no default toolchain).
    if (spawnSync('lake', ['--version'], {cwd: project, env}).status !== 0) {
      if (process.env.L1_REQUIRE === '1') throw new Error('L1_REQUIRE=1 but Lean (elan) is not installed');
      skip = 'Lean (elan) is not installed: models/lean is not built';
    }
    else {
      const b = spawnSync('lake', ['build', 'l1'], {cwd: project, encoding: 'utf8', env});
      if (b.status !== 0) buildError = `lake build l1 failed:\n${b.stdout}\n${b.stderr}`;
    }
  }
  const bin = override ?? join(project, '.lake/build/bin/l1');
  const run = cases => {
    if (buildError) throw new Error(buildError);
    const r = spawnSync(bin, [], {input: JSON.stringify(cases), encoding: 'utf8', maxBuffer: 1 << 28});
    if (r.status !== 0) throw new Error(`l1 failed (${r.status}): ${r.stderr}`);
    return JSON.parse(r.stdout);
  };
  return state = {skip, run};
}
export const frac = s => { const [n, d = '1'] = String(s).split('/'); return [BigInt(n), BigInt(d)]; };
export const eqFrac = ([a, b], [c, d]) => a * d === c * b;
export const fracToNumber = s => { const [n, d] = frac(s); return Number(n) / Number(d); };
