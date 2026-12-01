// CSS transforms only scale the preview on screen. Its layout viewport and measurements stay in CSS px.
export function fitFrames(root = document) {
  const observer = new ResizeObserver(entries => {
    for (const {target, contentRect} of entries) {
      if (!contentRect.width) continue;
      const scale = Math.min(1, contentRect.width / Number(target.dataset.width));
      target.style.setProperty('--scale', String(scale));
      target.style.height = Number(target.dataset.height) * scale + 'px';
    }
  });
  for (const frame of root.querySelectorAll('.fit')) {
    frame.style.width = frame.dataset.width + 'px';
    observer.observe(frame);
  }
  return observer;
}
