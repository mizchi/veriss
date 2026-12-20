// Taffy (models/taffy, executable `l1-taffy`) from Node: builds it with cargo and lays configurations out with it.
// Opt-in: built and run only with TAFFY=1 or TAFFY_REQUIRE=1, so the root tests (tools/gate.sh) do not compile Rust or
// fetch crates on every machine that has Lean. TAFFY_REQUIRE=1 (ci.yml's lean job) also makes a missing cargo an error,
// so the job meant to compare with Taffy cannot pass by skipping. Once opted in, a cargo that does not run and a build
// error are errors, not skips.
import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// A path, not URL.pathname: a checkout under a directory with a space would otherwise be percent-encoded.
const project = fileURLToPath(new URL('./', import.meta.url));
const env = { ...process.env, PATH: `${join(homedir(), '.cargo/bin')}:${process.env.PATH}` };
let state;
export function taffyOracle() {
  if (state) return state;
  let skip = false, buildError = null;
  if (process.env.TAFFY !== '1' && process.env.TAFFY_REQUIRE !== '1') {
    skip = 'Taffy is compared only with TAFFY=1 (CI\'s lean job sets TAFFY_REQUIRE=1)';
  } else {
    const v = spawnSync('cargo', ['--version'], { cwd: project, encoding: 'utf8', env });
    if (v.status !== 0) throw new Error(`TAFFY=1 or TAFFY_REQUIRE=1, but cargo does not run: ${v.error?.message ?? v.stderr}`);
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
