// #48: declarative shadow DOM. For each page, the static analysis lays out the flat tree (the shadow root in place of
// the host's children, slotted children in their slots, each tree styled by its own stylesheet, :host losing to the
// document's rules on the host) and the browser renders the same markup: every box named here has the same rectangle
// (Playwright's CSS locators pierce open shadow roots). The page-covering ad of the issue: a fixed wrapper whose shadow
// root holds two panels that take the pointer; the analysis reports each link occluded exactly where elementFromPoint
// at its centre is not the link (the point retargets to the host).
import {test, expect} from '@playwright/test';
import {analyzeHTML} from '../packages/veriss/src/html.mjs';

const width = 400, height = 300;
const g = 'display:grid;grid-template-columns:minmax(0,1fr)';
const base = `*{box-sizing:border-box;margin:0}html,body,main{${g}}body{background:#fff;color:#000}`;
// (Coefficients and constants are rationals: "1/2".)
const num = v => { const [n, d = '1'] = String(v).split('/'); return Number(n) / Number(d); };
const at = e => num(e.coefficient) * width + num(e.constant);
const analyzed = (body, css, options = {}) => analyzeHTML(`<html lang="en"><body><main>${body}</main></body></html>`, {name: 'P', css: base + css, viewport: {min: width, max: width, height: {min: height, max: height}}, ...options});
const load = (page, body, css) => page.setContent(`<!doctype html><html lang="en"><head><style>${base}${css}</style></head><body><main>${body}</main></body></html>`);

const pages = [
  {name: 'scoped styles', boxes: ['.in', '.y', '.h'],
    body: '<div class="h"><template shadowrootmode="open"><style>.in{display:block;height:30px;margin:4px 10px} .y{height:5px}</style><div class="in"></div></template><span class="light">light</span></div><div class="y"></div>',
    css: '.in{height:99px}.y{display:block;height:10px}'},
  {name: 'slots', boxes: ['.top', '.b1', '.d1', '.d2', '.fallback', '.h'],
    body: '<div class="h"><template shadowrootmode="open"><style>.top{height:10px}</style><div class="top"></div><slot name="b"></slot><slot></slot><slot name="c"><div class="fallback"></div></slot></template><div class="d1"></div><div class="b1" slot="b"></div><div class="d2"></div></div>',
    css: '.d1,.d2,.b1,.fallback{height:20px}.b1{width:50%}'},
  {name: 'document rules through the host', boxes: ['.k', '.k2'],
    body: '<div class="h"><template shadowrootmode="open"><div class="wrap"><slot></slot></div></template><div class="k"></div><div class="k2"></div></div>',
    css: '.h > .k{height:20px}.k + .k2{height:7px}.wrap .k{height:99px}'},
  {name: ':host against the document', boxes: ['.h', '.c'],
    body: '<div class="h"><template shadowrootmode="open"><style>:host{display:block;width:100px} :host(div.h){height:40px;padding-top:6px !important} :host > .c{height:12px}</style><div class="c"></div></template></div>',
    css: '.h{height:30px;padding-top:2px}'},
  {name: 'inheritance into the shadow tree', boxes: ['.in'],
    body: '<my-card class="h"><template shadowrootmode="open"><style>:host{display:block} .in{height:1em;width:2em}</style><div class="in"></div></template></my-card>',
    css: '.h{font-size:24px}'},
];

for (const p of pages) test(`declarative shadow DOM, ${p.name}: the analysis lays out the boxes the browser renders`, async ({page}) => {
  await page.setViewportSize({width, height});
  await load(page, p.body, p.css);
  const r = analyzed(p.body, p.css);
  expect(r.status, r.diagnostics.map(d => `${d.code} ${d.message}`).join('\n')).toBe('verified');
  for (const box of p.boxes) {
    const row = r.sizes.find(s => s.box === box);
    const b = await page.locator(box).first().boundingBox();
    expect(row, box).toBeTruthy();
    expect([at(row.rect.inlineStart), at(row.rect.blockStart), at(row.rect.inlineSize), at(row.rect.blockSize)], box).toEqual([b.x, b.y, b.width, b.height]);
  }
});

test('declarative shadow DOM: a cover in a shadow root occludes the links it is over, as elementFromPoint says', async ({page}) => {
  await page.setViewportSize({width, height});
  const css = 'a{display:block;height:20px;color:#000;width:60px}a.a2{margin-left:auto}';
  const links = '<a class="a1" href="/1">One</a><a class="a2" href="/2">Two</a><a class="a3" href="/3" style="margin-left:150px">Three</a>';
  const seen = new Set();
  for (const panel of ['120px', '40px']) {
    const shadow = `<template shadowrootmode="open"><style>:host{position:fixed;inset:0;z-index:3;pointer-events:none}.p{position:absolute;top:0;bottom:0;width:${panel};pointer-events:all;background:#eee}.l{left:0}.r{right:0}</style><div class="p l"></div><div class="p r"></div></template>`;
    const body = `${links}<div class="ad">${shadow}</div>`;
    await load(page, body, css);
    const r = analyzed(body, css, {accessibility: true, boxes: {a: {minInlineSize: 30, maxInlineSize: 30, intrinsicBlockSize: 20}}});
    for (const link of ['.a1', '.a2', '.a3']) {
      const b = await page.locator(link).boundingBox();
      const hit = await page.evaluate(([x, y, sel]) => document.elementFromPoint(x, y) === document.querySelector(sel), [b.x + b.width / 2, b.y + b.height / 2, link]);
      const occluded = r.diagnostics.some(d => d.code === 'E_A11Y_OCCLUDED' && d.box === link);
      expect(occluded, `${panel} ${link}: the link takes a click at its centre: ${hit}`).toBe(!hit);
      seen.add(hit);
    }
  }
  // (Both outcomes occur: the comparison is not vacuous.)
  expect([...seen].sort()).toEqual([false, true]);
});
