import {createRequire} from 'node:module';
import {readFileSync, writeFileSync, copyFileSync, mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {checkControls} from '../../examples/browser/press/check.mjs';
import {verifyMotion} from './signal-motion.mjs';

export async function buildPress(dir, examples) {
  const source = join(examples, 'press');
  const out = join(dir, 'press');
  const read = file => readFileSync(join(source, file), 'utf8');
  const controls = checkControls(read('PrintAction.svelte'));
  if (controls.status !== 'verified') {
    const issues = controls.states.flatMap(({choices, report}) => report.diagnostics.slice(0, 1)
      .map(d => JSON.stringify(choices) + ' ' + d.code + ' ' + d.message));
    const errors = (controls.compileErrors ?? []).map(e => e.line + ':' + e.column + ' ' + e.code + ' ' + e.message);
    throw Error('PrintAction ' + controls.status + ': ' + [...errors, ...issues, ...controls.unknowns.map(u => u.message)].join('\n'));
  }
  const css = read('studio.css'), frames = read('frames.css');
  const times = new Map([['screen', new Set(['screen 420ms ease-out both'])], ['pass', new Set(['pass 320ms ease-out both'])]]);
  const require = createRequire(join(examples, 'package.json'));
  const {compile} = require('svelte/compiler');
  const {build} = require('esbuild');
  const styles = new Map();
  const bundle = await build({
    entryPoints: [join(source, 'main.mjs')], outfile: join(out, 'app.mjs'),
    bundle: true, write: false, minify: true, format: 'esm', conditions: ['browser', 'production'],
    plugins: [{name: 'svelte', setup(builder) {
      builder.onLoad({filter: /\.svelte$/}, ({path}) => {
        const {js, css} = compile(readFileSync(path, 'utf8'), {filename: path, generate: 'client', dev: false});
        if (css?.code) styles.set(path, css.code);
        return {contents: js.code, resolveDir: source};
      });
    }}],
  });
  const componentCSS = [...styles.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, style]) => style).join('\n');
  const bindings = verifyMotion(css + componentCSS, frames, times).map(({name, animation}) =>
    '.impression .fx[aria-hidden="true"] .fx-' + name + '{animation:' + animation + '}');
  mkdirSync(out, {recursive: true});
  copyFileSync(join(source, 'index.html'), join(out, 'index.html'));
  writeFileSync(join(out, 'studio.css'), css + '\n' + frames + '\n@media(prefers-reduced-motion:no-preference){\n' + bindings.join('\n') + '\n}');
  writeFileSync(join(out, 'app.css'), componentCSS);
  writeFileSync(join(out, 'app.mjs'), bundle.outputFiles[0].contents);
}
