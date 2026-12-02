import {test, expect} from '@playwright/test';
import {diffLayout} from '../packages/veriss/src/diff.mjs';

test('generated stylesheet pairs agree with browser rectangles at their reported witnesses and boundaries', async ({page}) => {
  test.slow();
  const html = '<!doctype html><html lang="en"><body><main><div id="box"></div></main></body></html>';
  const common = '*{box-sizing:border-box;margin:0}html,body,main{display:grid;grid-template-columns:minmax(0,1fr)}#box{width:50%;height:24px}';
  let seed = 177;
  const next = n => { seed = (Math.imul(seed,1664525)+1013904223) >>> 0; return seed % n; };
  for (let i=0; i<6; i++) {
    const start = 360 + next(40), end = start + 3 + next(12);
    const before = common, effect = ['height:32px','display:none','width:'+((start+2)/2)+'px'][i%3];
    const after = common + `@media (min-width:${start}px) and (max-width:${end}px){#box{${effect}}}`;
    const diff = diffLayout(html,{before,after,targets:['box'],viewport:{min:350,max:450,height:160}});
    expect(diff.status).toBe('changed');
    const widths = [start-1,start,start+2,end,end+1,...diff.shots.map(s=>s.width)];
    for (const width of new Set(widths)) {
      await page.setViewportSize({width,height:160});
      const read = async css => {
        await page.setContent(html.replace('<body>','<head><style>'+css+'</style></head><body>'));
        return page.locator('#box').evaluate(el => {
          if (!el.getClientRects().length) return null;
          const {x,y,width,height} = el.getBoundingClientRect();
          return {inlineStart:x,blockStart:y,inlineSize:width,blockSize:height};
        });
      };
      const a=await read(before), b=await read(after);
      const measured = a && b ? Object.keys(a).filter(key=>a[key]!==b[key]) : ['presence'];
      const change = diff.changes.find(({range:r})=>(width>r.min || width===r.min && r.minInclusive) && (width<r.max || width===r.max && r.maxInclusive));
      expect(change?.fields ?? [], `case ${i}, width ${width}`).toEqual(measured);
    }
  }
});
