import {observeLayoutShifts} from 'veriss/runtime';

export function createPressMonitor(root, update) {
  const anchors = [...root.querySelectorAll('[data-anchor]')].map(node => node.dataset.anchor);
  const bounds = () => anchors.map(name => {
    const r = root.querySelector('[data-anchor="' + name + '"]').getBoundingClientRect();
    return [r.left + scrollX, r.top + scrollY, r.width, r.height];
  });
  let frame = 0, baseline, width, height, maximum = 0, target = '', version = 0;
  const cls = observeLayoutShifts({onShift(event) {
    const sources = event.sources.map(source => source.selector).filter(Boolean);
    update({cls: event.cls, sources: [...new Set(sources)]});
  }});
  update({cls: cls.cls});
  function sample() {
    const current = bounds();
    current.forEach((rect, i) => rect.forEach((value, j) => {
      const delta = Math.abs(value - baseline[i][j]);
      if (delta > maximum) { maximum = delta; target = anchors[i]; }
    }));
  }
  return {
    begin() {
      const run = ++version;
      cancelAnimationFrame(frame);
      if (!baseline || width !== innerWidth || height !== innerHeight) {
        baseline = bounds();
        maximum = 0;
        target = '';
        width = innerWidth;
        height = innerHeight;
      } else sample();
      update({busy: true});
      return () => {
        if (run !== version) return;
        const animations = root.querySelector('.impression').getAnimations({subtree: true});
        let finished = false;
        Promise.allSettled(animations.map(a => a.finished)).then(() => { finished = true; });
        const step = () => {
          if (run !== version) return;
          if (width !== innerWidth || height !== innerHeight) {
            baseline = null;
            update({busy: false, drift: null, target: ''});
            return;
          }
          sample();
          if (!finished) { frame = requestAnimationFrame(step); return; }
          baseline = null;
          update({busy: false, drift: maximum, target, cls: cls.cls});
        };
        frame = requestAnimationFrame(step);
      };
    },
    destroy() { version++; cancelAnimationFrame(frame); cls.disconnect(); },
  };
}
