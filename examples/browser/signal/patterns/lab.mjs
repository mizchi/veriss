import { observeLayoutShifts } from '../../runtime.mjs';
import { detents, dialSteps, duration, irisRadius, meterAt, patterns, strokeOffset } from './program.mjs';

const el = (id) => document.getElementById(id);
const scope = el('scope'),
  seek = el('seek'),
  play = el('play'),
  port = document.querySelector('.scroll-port');
const anchors = [...document.querySelectorAll('[data-anchor]')];
const buttons = [...document.querySelectorAll('[data-choice]')];
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const monitor = observeLayoutShifts({
  onShift: (record) => {
    el('cls').textContent = record.cls.toFixed(4);
  },
});
const lens = document.querySelector('.object canvas');
const daylight = document.querySelector('.day-land');
const ink = document.querySelector('.pulse-ink');
const flightPath = document.querySelector('.flight-path');
const aircraft = document.querySelector('.aircraft');
let routeLength;

function drawFlight(progress) {
  // The path is fixed in viewBox coordinates. Measure it after the scene is visible.
  routeLength ??= flightPath.getTotalLength();
  const distance = routeLength * progress;
  const position = flightPath.getPointAtLength(distance);
  const before = flightPath.getPointAtLength(Math.max(0, distance - 0.5));
  const after = flightPath.getPointAtLength(Math.min(routeLength, distance + 0.5));
  const heading = Math.atan2(after.y - before.y, after.x - before.x) * 180 / Math.PI;
  aircraft.setAttribute('transform', `translate(${position.x} ${position.y}) rotate(${heading})`);
}
let selected,
  effects = [],
  time = 0,
  started = null,
  pending = 0,
  trailing = 0;
let initial,
  peak = 0,
  generation = 0,
  drawArray,
  unavailable = false,
  loading = false;

function bounds() {
  return anchors.flatMap((node) => {
    const r = node.getBoundingClientRect();
    return [r.left + scrollX, r.top + scrollY, r.width, r.height];
  });
}
function sample() {
  const current = bounds();
  current.forEach((v, i) => {
    peak = Math.max(peak, Math.abs(v - initial[i]));
  });
  el('drift').textContent = String(Number(peak.toFixed(3)));
  el('cls').textContent = monitor.supported ? monitor.cls.toFixed(4) : '未対応';
}
function drawLens(t) {
  const ctx = lens.getContext('2d'),
    { frequency, gain } = meterAt(t);
  ctx.clearRect(0, 0, lens.width, lens.height);
  ctx.save();
  ctx.translate(360, 182);
  ctx.rotate(-0.24);
  for (let i = 0; i < 9; i++) {
    const x = (i - 4) * (17 + gain * 28),
      r = 60 + 16 * Math.cos(i * 0.82);
    ctx.beginPath();
    ctx.ellipse(x, 0, 18, r, 0, 0, 2 * Math.PI);
    ctx.fillStyle = i % 2 ? '#243f3d' : `hsl(${176 - 43 * gain} 49% 69%)`;
    ctx.fill();
    ctx.strokeStyle = i % 2 ? '#d3f779' : '#172424';
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = '#d3f779';
  ctx.font = 'bold 19px monospace';
  ctx.fillText(frequency.toFixed(1) + ' MHz    GAIN ' + gain.toFixed(2), 28, 345);
}
function render(ms, fromScroll = false) {
  time = Math.max(0, Math.min(duration, ms));
  let effectTime = time;
  if (selected.id === 'dial') {
    // Sample inside each constant interval. WebKit can round a seek exactly at
    // a steps() boundary down to the previous detent. Seek past the active
    // interval at the end so the forwards fill resolves to the final keyframe.
    const interval = duration / dialSteps;
    effectTime = time === duration ? duration + 1 : (detents.sample(time).value + 0.5) * interval;
  }
  for (const a of effects) a.currentTime = effectTime;
  const progress = time / duration;
  if (selected.id === 'iris') daylight.style.clipPath = `circle(${irisRadius.sample(time).value}% at 50% 50%)`;
  if (selected.id === 'waveform') ink.style.strokeDashoffset = String(strokeOffset.sample(time).value);
  if (selected.id === 'route') drawFlight(progress);
  if (selected.id === 'instances') drawArray?.(progress);
  if (selected.id === 'object') drawLens(progress);
  seek.value = Math.round(time);
  el('position').textContent = Math.round(time) + ' ms';
  if (selected.id === 'scroll' && !fromScroll) {
    const y = (time / duration) * (port.scrollHeight - port.clientHeight);
    if (Math.abs(port.scrollTop - y) > 1) port.scrollTop = y;
  }
}
function report() {
  play.disabled = loading || unavailable || reduce.matches;
  seek.disabled = play.disabled;
  const active = started !== null;
  play.textContent = active ? 'Ⅱ 停止' : '▶ 再生';
  play.setAttribute('aria-label', active ? '停止' : '再生');
  let budget = '';
  if (monitor.supported) {
    try {
      monitor.assertBudget(0);
    } catch {
      budget = ' · CLS 予算超過';
    }
  }
  el('state').textContent = loading
    ? '立体データを読み込み中'
    : unavailable
      ? '描画モジュールを読み込めませんでした'
      : (reduce.matches ? 'モーション軽減 · 静止表示' : active ? '再生中' : '停止中') +
        (peak ? ' · 操作部の変位を検出' : '') +
        budget;
}
function observe() {
  trailing = 2;
  if (!pending) pending = requestAnimationFrame(tick);
}
function tick(now) {
  pending = 0;
  if (started !== null) {
    render(now - started);
    if (time === duration) {
      started = null;
      trailing = 2;
    }
  }
  sample();
  if (started !== null || trailing-- > 0) pending = requestAnimationFrame(tick);
  else report();
}
function toggle() {
  if (play.disabled) return;
  if (started === null) {
    if (time >= duration) render(0);
    started = performance.now() - time;
  } else started = null;
  report();
  observe();
}
function scrub(ms, fromScroll = false) {
  if (loading || unavailable || reduce.matches) return;
  started = null;
  render(ms, fromScroll);
  sample();
  report();
  observe();
}
async function select(pattern, autoplay) {
  const version = ++generation;
  initial = bounds();
  peak = 0;
  started = null;
  effects = [];
  selected = pattern;
  unavailable = false;
  loading = false;
  scope.dataset.mode = pattern.id;
  for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.choice === pattern.id));
  el('medium').textContent = pattern.medium;
  for (const copy of document.querySelectorAll('[data-description]')) {
    copy.setAttribute('aria-hidden', String(copy.dataset.description !== pattern.id));
  }
  el('coverage').textContent = pattern.tracks.length ? 'CSS + 実測' : '描画を実測';
  port.hidden = pattern.id !== 'scroll' || reduce.matches;
  effects = scope.getAnimations({ subtree: true });
  if (pattern.id === 'instances' && !drawArray) {
    loading = true;
    report();
    try {
      const { createArray } = await import('./array.mjs');
      if (version !== generation) return;
      drawArray = createArray(document.querySelector('.array canvas'));
    } catch {
      if (version !== generation) return;
      unavailable = true;
    }
    loading = false;
  }
  render(autoplay && !reduce.matches ? 0 : duration);
  sample();
  report();
  observe();
  if (autoplay && !play.disabled) toggle();
}
play.addEventListener('click', toggle);
seek.addEventListener('input', () => scrub(Number(seek.value)));
port.addEventListener('scroll', () => {
  if (selected.id !== 'scroll' || port.hidden) return;
  const ms = (duration * port.scrollTop) / (port.scrollHeight - port.clientHeight);
  // Ignore the native event from our own rounded scrollTop writes during playback/seek.
  if (Math.abs(ms - time) > duration / (port.scrollHeight - port.clientHeight) + 0.5) scrub(ms, true);
});
function fromHash(autoplay) {
  const p = patterns.find((p) => '#' + p.id === location.hash) ?? patterns[0];
  select(p, autoplay);
}
for (const b of buttons)
  b.addEventListener('click', () => {
    const hash = '#' + b.dataset.choice;
    if (location.hash !== hash) history.pushState(null, '', hash);
    fromHash(true);
  });
window.addEventListener('hashchange', () => fromHash(false));
reduce.addEventListener('change', () => select(selected, false));
window.addEventListener('resize', () => {
  initial = bounds();
  peak = 0;
  observe();
});
fromHash(false);
