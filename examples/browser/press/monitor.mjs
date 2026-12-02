import {observeLayoutShifts} from 'veriss/runtime';

export function createPressMonitor(root, update) {
  const anchors = [...root.querySelectorAll('[data-anchor]')].map(node => node.dataset.anchor);
  const bounds = () => anchors.map(name => {
    const rect = root.querySelector('[data-anchor="' + name + '"]').getBoundingClientRect();
    return [rect.left + scrollX, rect.top + scrollY, rect.width, rect.height];
  });
  function localRect([x, y, width, height]) {
    const origin = root.getBoundingClientRect();
    return [x - (origin.left + scrollX), y - (origin.top + scrollY), width, height];
  }
  let frame = 0, baseline, width, height, maximum = 0, target = '', version = 0;
  let outline = null;
  function invalidate() {
    version++;
    cancelAnimationFrame(frame);
    baseline = outline = null;
    update({busy: false, drift: null, target: '', outline: null});
  }
  window.addEventListener('resize', invalidate);
  const cls = observeLayoutShifts({onShift(event) {
    const sources = event.sources.map(source => source.selector).filter(Boolean);
    update({cls: event.cls, sources: [...new Set(sources)]});
  }});
  update({cls: cls.cls});
  function sample() {
    const current = bounds();
    current.forEach((rect, i) => rect.forEach((value, j) => {
      const delta = Math.abs(value - baseline[i][j]);
      if (delta > maximum) {
        maximum = delta;
        target = anchors[i];
        outline = {before: baseline[i], after: rect};
      }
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
        outline = null;
        width = innerWidth;
        height = innerHeight;
      } else sample();
      update({busy: true, outline: null});
      return (movement = Promise.resolve()) => {
        if (run !== version) return;
        const animations = root.querySelector('.impression').getAnimations({subtree: true});
        let finished = false;
        Promise.allSettled([movement, ...animations.map(a => a.finished)]).then(() => { finished = true; });
        const step = () => {
          if (run !== version) return;
          if (width !== innerWidth || height !== innerHeight) {
            invalidate();
            return;
          }
          sample();
          if (!finished) { frame = requestAnimationFrame(step); return; }
          baseline = null;
          const overlay = outline && {before: localRect(outline.before), after: localRect(outline.after)};
          update({busy: false, drift: maximum, target, outline: overlay, cls: cls.cls});
        };
        frame = requestAnimationFrame(step);
      };
    },
    destroy() {
      version++;
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', invalidate);
      cls.disconnect();
    },
  };
}
