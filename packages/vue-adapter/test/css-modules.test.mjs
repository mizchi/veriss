import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createSSRApp} from 'vue';
import {renderToString} from 'vue/server-renderer';
import {parse} from 'vue/compiler-sfc';
import {lint} from 'veriss-adapter-core';
import {expandVue, analyzeVue} from '../src/index.mjs';

const pageCSS = '*{box-sizing:border-box;margin:0}html,body{display:grid;grid-template-columns:minmax(0,1fr)}';
const viewport = {min: 320, max: 800, height: {min: 600, max: 900}};
const classOf = (html, tag) => new RegExp(`<${tag} class="([^"]*)"`).exec(html)?.[1].split(' ').filter(Boolean);
const sfc = (template, style, attrs = 'module') => `<template>\n${template}\n</template>\n\n<style ${attrs}>\n${style}</style>\n`;

test('<style module>: $style.x is the module\'s class, renamed; its CSS is the analysis\'s', () => {
  const source = sfc(`  <div :class="$style.card"><h2 :class="big ? $style['title-big'] : $style.title">t</h2></div>`,
    '.card { display: grid; }\n.title { font-size: 12px; }\n.title-big { font-size: 20px; }\n');
  const {states, css, unknowns} = expandVue(source, {file: '/src/Card.vue'});
  assert.deepEqual(unknowns, []);
  assert.equal(states.length, 2);
  const big = states.find(s => s.choices.big === true);
  assert.deepEqual(classOf(big.html, 'div'), ['cm-Card-card']);
  assert.deepEqual(classOf(big.html, 'h2'), ['cm-Card-title-big']);
  assert.match(css, /\.cm-Card-card\{display:grid\}/);
  assert.match(css, /\.cm-Card-title-big\{font-size:20px\}/);
});

test('<style module>: each state is the markup Vue server-renders with $style as the module\'s exports', async () => {
  const source = sfc(`  <section :class="[$style.panel, { [$style.dark]: dark }]"><p :class="classes.note">x</p></section>`,
    '.panel { padding: 4px; }\n.dark { color: white; }\n', 'module') + '\n<style module="classes">\n.note { margin: 0; }\n</style>\n';
  const {states, unknowns} = expandVue(source, {file: '/src/Panel.vue'});
  assert.deepEqual(unknowns, []);
  assert.equal(states.length, 2);
  const $style = {panel: 'cm-Panel-panel', dark: 'cm-Panel-dark'}, classes = {note: 'cm-Panel-classes-note'};
  for (const s of states) {
    const html = await renderToString(createSSRApp({template: parse(source).descriptor.template.content, data: () => ({dark: s.choices.dark}), computed: {$style: () => $style, classes: () => classes}}));
    assert.equal(html.replace(/<!--[^]*?-->/g, ''), s.html, JSON.stringify(s.choices));
  }
});

test('<style module>: a class the module does not define is an error at the template line that reads it', () => {
  const source = sfc(`  <div :class="$style.card">\n    <h3 :class="$style.titel">x</h3>\n  </div>`, '.card { display: block; }\n.title { font-size: 1rem; }\n');
  const report = analyzeVue(source, {pageCSS, viewport, selectors: true, file: '/src/Box.vue'});
  const e = report.findings.find(f => f.code === 'E_CSS_MODULE_CLASS');
  assert.ok(e, JSON.stringify(report.findings.map(f => f.code)));
  assert.equal(e.line, 3);
  assert.match(e.message, /titel/);
  assert.equal(report.status, 'violated');
});

test('<style module>: a selector the markup does not hold is reported at its line in the SFC, with the classes as written', () => {
  const source = sfc(`  <ul :class="$style.menu"><li><a :class="$style.link">x</a></li></ul>`, '.menu {\n  display: grid;\n}\n.menu > .link {\n  color: red;\n}\n.unused {\n  color: blue;\n}\n');
  const result = analyzeVue(source, {pageCSS, viewport, selectors: true, file: '/src/Menu.vue'});
  const messages = lint(result, {file: 'Menu.vue', source});
  const relation = messages.find(m => m.code === 'W_CSS_SELECTOR_RELATION');
  assert.ok(relation, JSON.stringify(messages.map(m => m.code)));
  // the SFC: <template> (1), markup (2), </template> (3), blank (4), <style module> (5), .menu { (6)
  assert.deepEqual([relation.file, relation.line], ['Menu.vue', 9]);
  assert.match(relation.message, /\.menu > \.link/);
  assert.doesNotMatch(relation.message, /cm-/);
  const unmatched = messages.find(m => m.code === 'W_CSS_SELECTOR_UNMATCHED');
  assert.ok(unmatched);
  assert.deepEqual([unmatched.file, unmatched.line], ['Menu.vue', 12]);
});

test('<style module>: the fixed selector is not reported (the control)', () => {
  const source = sfc(`  <ul :class="$style.menu"><li><a :class="$style.link">x</a></li></ul>`, '.menu {\n  display: grid;\n}\n.menu .link {\n  color: red;\n}\n');
  const result = analyzeVue(source, {pageCSS, viewport, selectors: true, file: '/src/Menu.vue'});
  assert.deepEqual(lint(result, {file: 'Menu.vue', source}).filter(m => m.severity !== 'info').map(m => m.code), []);
});

test('<style module>: the module\'s CSS lays out the element (a fixed width overflows)', () => {
  const source = sfc(`  <div :class="$style.card"><p>x</p></div>`, '.card {\n  width: 480px;\n}\n');
  const report = analyzeVue(source, {pageCSS, viewport, assumeText: true, file: '/src/Wide.vue'});
  const size = report.findings.find(f => f.code === 'E_LAYOUT_ITEM_SIZE');
  assert.ok(size, JSON.stringify(report.findings.map(f => f.code)));
  assert.match(size.message, /^\.card requires 480px/);
});

test('<style module>: :global(…) reaches past the component; a rule with no class of the module is global', () => {
  const source = sfc(`  <section :class="$style.panel"><p>x</p></section>`, ':global(.dark) .panel {\n  color: white;\n}\np {\n  margin: 0;\n}\n');
  const codes = analyzeVue(source, {pageCSS, viewport, file: '/src/Panel.vue'}).findings.map(f => f.code);
  assert.ok(codes.includes('E_SCOPE_ESCAPE'), JSON.stringify(codes));
  assert.ok(codes.includes('E_SCOPE_GLOBAL'), JSON.stringify(codes));
});

test('<style module> beside <style scoped>: each sheet keeps its own mode', () => {
  const source = sfc(`  <div :class="$style.box"><p class="note">x</p></div>`, '.box { padding: 4px; }\n') + '\n<style scoped>\n.note { margin: 0; }\n</style>\n';
  const report = analyzeVue(source, {pageCSS, viewport, file: '/src/Both.vue'});
  assert.deepEqual(report.findings.filter(f => /^E_SCOPE_/.test(f.code)).map(f => f.code), []);
});

test('<style module>: what is not read statically is Unknown', () => {
  const dynamic = expandVue(sfc(`  <div :class="$style[tone]">x</div>`, '.a { color: red; }\n'), {file: '/src/D.vue'});
  assert.ok(dynamic.unknowns.some(u => u.code === 'U_CSS_MODULES'), JSON.stringify(dynamic.unknowns));
  const camel = expandVue(sfc(`  <div :class="$style.boxWide">x</div>`, '.box-wide { color: red; }\n'), {file: '/src/C.vue'});
  assert.ok(camel.unknowns.some(u => u.code === 'U_CSS_MODULES' && /localsConvention/.test(u.message)), JSON.stringify(camel.unknowns));
  const scss = expandVue(sfc(`  <div :class="$style.a">x</div>`, '.a { color: red; }\n', 'module lang="scss"'), {file: '/src/S.vue'});
  assert.ok(scss.unknowns.some(u => u.code === 'U_VUE_CSS_MODULE'), JSON.stringify(scss.unknowns));
  const scoped = expandVue(sfc(`  <div :class="$style.a">x</div>`, '.a { color: red; }\n', 'module scoped'), {file: '/src/M.vue'});
  assert.ok(scoped.unknowns.some(u => u.code === 'U_VUE_CSS_MODULE'), JSON.stringify(scoped.unknowns));
});

test('<style module>: composes from a module next to the SFC is read from disk', () => {
  const dir = mkdtempSync(join(tmpdir(), 'vcm-'));
  writeFileSync(join(dir, 'ring.module.css'), '.ring { outline: 1px solid; }\n');
  const {states, unknowns} = expandVue(sfc(`  <button :class="$style.primary">x</button>`, ".primary {\n  composes: ring from './ring.module.css';\n  color: red;\n}\n"), {file: join(dir, 'Btn.vue')});
  assert.deepEqual(unknowns, []);
  assert.deepEqual(classOf(states[0].html, 'button').sort(), ['cm-Btn-primary', 'cm-ring-ring']);
});

test('<style module> of two composed children named alike (a/Card.vue, b/Card.vue): each keeps its own classes and rules', () => {
  const dir = mkdtempSync(join(tmpdir(), 'vcm-compose-'));
  for (const [sub, rule] of [['a', 'width: 480px;'], ['b', 'max-width: 100%;']]) {
    mkdirSync(join(dir, sub));
    writeFileSync(join(dir, sub, 'Card.vue'), sfc(`  <div :class="$style.card"><p>x</p></div>`, `.card {\n  ${rule}\n}\n`));
  }
  const file = join(dir, 'Page.vue');
  const source = `<script setup>\nimport ACard from './a/Card.vue';\nimport BCard from './b/Card.vue';\n</script>\n\n<template>\n  <main><ACard /><BCard /></main>\n</template>\n`;
  writeFileSync(file, source);
  const [html] = expandVue(source, {file, composeChildren: true}).states.map(s => s.html);
  const [a, b] = [...html.matchAll(/<div class="([^"]+)"/g)].map(m => m[1]);
  assert.ok(a && b && a !== b, html);
  // b's max-width does not reach a's card: a still overflows the narrow viewport
  const report = analyzeVue(source, {pageCSS, viewport, assumeText: true, file, compose: true});
  const size = report.findings.find(f => f.code === 'E_LAYOUT_ITEM_SIZE');
  assert.ok(size, JSON.stringify(report.findings.map(f => f.code)));
  assert.match(size.message, /^\.card requires 480px/);
});

test('useCssModule(): a top-level const in <script setup> reads the module like $style (the named one with its name)', () => {
  const source = `<script setup>\nimport { useCssModule, useCssModule as named } from 'vue';\nconst s = useCssModule();\nconst c = named('classes');\n</script>\n\n`
    + sfc(`  <div :class="[s.card, { [s.dark]: dark }]">\n    <p :class="c.note">x</p>\n    <p :class="s.titel">y</p>\n  </div>`, '.card { padding: 4px; }\n.dark { color: white; }\n')
    + '\n<style module="classes">\n.note { margin: 0; }\n</style>\n';
  const {states, unknowns, templateErrors} = expandVue(source, {file: '/src/Hook.vue'});
  assert.deepEqual(unknowns, []);
  const dark = states.find(s => s.choices.dark === true);
  assert.deepEqual(classOf(dark.html, 'div'), ['cm-Hook-card', 'cm-Hook-dark']);
  assert.deepEqual(classOf(dark.html, 'p'), ['cm-Hook-classes-note']);
  assert.deepEqual(templateErrors.map(e => [e.code, e.line]), [['E_CSS_MODULE_CLASS', 10]]);
});

test('useCssModule(): what is not a top-level const with a literal name stays Unknown', () => {
  const style = '.a { color: red; }\n';
  const cases = {
    'a name that is an expression': `const s = useCssModule(name);`,
    'a call inside a function': `const f = () => useCssModule();\nconst s = f();`,
    'a let': `let s = useCssModule();`,
    'a module that is not there': `const s = useCssModule('missing');`,
  };
  for (const [what, code] of Object.entries(cases)) {
    const source = `<script setup>\nimport { useCssModule } from 'vue';\n${code}\n</script>\n\n` + sfc(`  <div :class="s.a">x</div>`, style);
    const {unknowns} = expandVue(source, {file: '/src/H.vue'});
    assert.ok(unknowns.some(u => u.code === 'U_VUE_CSS_MODULE' && /useCssModule/.test(u.message)), `${what}: ${JSON.stringify(unknowns)}`);
  }
  const options = `<script>\nimport { useCssModule } from 'vue';\nexport default { setup() { return { s: useCssModule() }; } };\n</script>\n\n` + sfc(`  <div :class="s.a">x</div>`, style);
  assert.ok(expandVue(options, {file: '/src/O.vue'}).unknowns.some(u => u.code === 'U_VUE_CSS_MODULE'), 'setup() in <script>');
});
