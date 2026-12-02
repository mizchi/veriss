// The receiver's only animation bindings are generated from the keyframes checked here.
import {createRequire} from 'node:module';
import {readFileSync, writeFileSync, copyFileSync, mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {analyzeHTML} from '../../packages/veriss/src/html.mjs';

const postcss = createRequire(new URL('../../packages/veriss/package.json', import.meta.url))('postcss');
const probe = '<main class="rack"><div class="effect"></div><div class="anchor"></div></main>';
const geometry = '*{margin:0;box-sizing:border-box}.rack{display:grid;grid-template-columns:minmax(0,1fr)}.effect,.anchor{height:64px}';
const viewport = {min: 320, max: 1920, height: {min: 400, max: 1200}};

export function verifyMotion(stationCSS, motionCSS, timings) {
  const still = postcss.parse(stationCSS);
  still.walkAtRules(/^(?:import|(?:-\w+-)?keyframes)$/i, rule => { throw Error('Unexpected @' + rule.name + ' in station.css'); });
  still.walkDecls(/^(?:-(?:webkit|moz)-)?(?:animation|transition)(?:-|$)/i, decl => { throw Error('Unexpected ' + decl.prop + ' in station.css'); });
  const checked = [];
  for (const rule of postcss.parse(motionCSS).nodes) {
    if (rule.type === 'comment') continue;
    if (rule.type !== 'atrule' || rule.name !== 'keyframes' || !/^[a-z]+$/.test(rule.params)) throw Error('Expected a named @keyframes rule');
    const name = rule.params;
    if (checked.some(frame => frame.name === name)) throw Error('Duplicate keyframes: ' + name);
    const animation = name + ' 1150ms cubic-bezier(.22,.7,.23,1) both';
    const shorthands = timings ? timings.get(name) : new Set([animation]);
    if (!shorthands?.size) throw Error('Unbound keyframes: ' + name);
    for (const shorthand of shorthands) {
      const report = analyzeHTML(probe, {name, viewport, css: geometry + rule.toString() + '.effect{animation:' + shorthand + '}'});
      if (report.status !== 'verified') throw Error(name + ': ' + report.status + ' ' + report.diagnostics.map(d => d.code).join(', '));
    }
    // Even a height change which happens to leave this probe in place is outside the demo's contract.
    for (const step of rule.nodes ?? []) {
      if (step.type !== 'rule' || !step.nodes.length) throw Error('Expected a keyframe step in ' + name);
      for (const d of step.nodes) {
        if (d.type !== 'decl' || !['opacity','transform'].includes(d.prop) || d.important) throw Error('Unsupported keyframe declaration: ' + (d.prop ?? d.type));
      }
    }
    checked.push({name, status: 'verified', animation: shorthands.values().next().value, timings: [...shorthands]});
  }
  if (checked.length === 0) throw Error('No keyframes to verify');
  return checked;
}

export function buildSignal(dir, source) {
  const out = join(dir, 'signal');
  mkdirSync(out, {recursive: true});
  const read = file => readFileSync(join(source, 'signal', file), 'utf8');
  const css = read('station.css'), frames = read('motion.css');
  const checked = verifyMotion(css, frames);
  const bindings = checked.map(({name, animation}) => '#receiver.playing .sky[aria-hidden="true"] .fx-' + name + '{animation:' + animation + '}');
  writeFileSync(join(out, 'motion.css'), frames + '\n@media (prefers-reduced-motion: no-preference){\n' + bindings.join('\n') + '\n}\n');
  writeFileSync(join(out, 'station.css'), css);
  writeFileSync(join(out, 'index.html'), read('index.html').replace('<!--CHECKED-->', String(checked.length)));
  copyFileSync(join(source, 'signal/signal.mjs'), join(out, 'signal.mjs'));
}
