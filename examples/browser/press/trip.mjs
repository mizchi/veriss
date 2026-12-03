// Distances along the drawn street segments, in the map's coordinate system.
export function measurePath(path) {
  const distances = [0];
  for (let i = 1; i < path.length; i++) {
    const [x, y] = path[i], [prevX, prevY] = path[i-1];
    distances.push(distances[i-1] + Math.hypot(x - prevX, y - prevY));
  }
  return distances;
}

export function locateCourier(path, distances, distance) {
  let vertex = 0;
  while (vertex + 1 < path.length && distances[vertex + 1] <= distance) vertex++;
  const [x, y] = path[vertex];
  const next = path[vertex + 1] ?? path[vertex];
  const t = vertex === path.length - 1 ? 0 : (distance - distances[vertex]) / (distances[vertex + 1] - distances[vertex]);
  return {vertex, x: x + (next[0] - x) * t, y: y + (next[1] - y) * t};
}

export function moveCourier(from, to, onFrame, duration = 650) {
  let frame, done;
  const finished = new Promise(resolve => { done = resolve; });
  const start = performance.now();
  const preference = matchMedia('(prefers-reduced-motion: reduce)');
  function step(now) {
    const t = preference.matches || from === to ? 1 : Math.max(0, Math.min(1, (now - start) / duration));
    onFrame(t === 1 ? to : from + (to - from) * t);
    if (t === 1) done();
    else frame = requestAnimationFrame(step);
  }
  step(start);
  return {finished, cancel() { cancelAnimationFrame(frame); done(); }};
}
