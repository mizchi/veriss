// Taffy (models/taffy, executable `l1-taffy`) from Node: builds it with cargo and lays configurations out with it.
// Opt-in: built and run only with TAFFY=1 or TAFFY_REQUIRE=1, so the root tests (tools/gate.sh) do not compile Rust or
// fetch crates on every machine that has Lean. TAFFY_REQUIRE=1 (ci.yml's lean job) also makes a missing cargo an error,
// so the job meant to compare with Taffy cannot pass by skipping. Once opted in, a build error is an error, not a skip.
import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';

const project = new URL('./', import.meta.url).pathname;
const env = { ...process.env, PATH: `${join(homedir(), '.cargo/bin')}:${process.env.PATH}` };
let state;
export function taffyOracle() {
  if (state) return state;
  let skip = false, buildError = null;
  if (process.env.TAFFY !== '1' && process.env.TAFFY_REQUIRE !== '1') {
    skip = 'Taffy is compared only with TAFFY=1 (CI\'s lean job sets TAFFY_REQUIRE=1)';
  } else if (spawnSync('cargo', ['--version'], { cwd: project, env }).status !== 0) {
    if (process.env.TAFFY_REQUIRE === '1') throw new Error('TAFFY_REQUIRE=1 but cargo is not installed');
    skip = 'cargo is not installed: models/taffy is not built';
  } else {
    const b = spawnSync('cargo', ['build', '--release', '--locked', '--quiet'], { cwd: project, encoding: 'utf8', env });
    if (b.status !== 0) buildError = `cargo build failed:\n${b.stdout}\n${b.stderr}`;
  }
  const bin = join(project, 'target/release/l1-taffy');
  /** The border boxes `[x, y, w, h]` of each case's items; `flags` sets TAFFY_RAW or TAFFY_ROUND, for the controls. */
  const run = (cases, flags = {}) => {
    if (buildError) throw new Error(buildError);
    const r = spawnSync(bin, [], { input: JSON.stringify(cases), encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, ...flags } });
    if (r.status !== 0) throw new Error(`l1-taffy failed (${r.status}): ${r.stderr}`);
    return JSON.parse(r.stdout);
  };
  return state = { skip, run };
}
