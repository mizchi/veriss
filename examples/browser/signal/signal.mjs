import {observeLayoutShifts} from '../runtime.mjs';

const receiver = document.querySelector('#receiver');
const buttons = [...document.querySelectorAll('[data-station]')];
const anchors = [...document.querySelectorAll('[data-anchor]')];
const cls = document.querySelector('#cls');
const drift = document.querySelector('#drift');
const status = document.querySelector('#status');
const frequency = document.querySelector('#frequency');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const monitor = observeLayoutShifts({onShift: () => { cls.textContent = monitor.cls.toFixed(4); }});
const frame = () => new Promise(done => requestAnimationFrame(done));
let revision = 0;

function bounds() {
  return anchors.flatMap(node => {
    const r = node.getBoundingClientRect();
    return [r.left + scrollX, r.top + scrollY, r.width, r.height];
  });
}

async function tune(button) {
  const run = ++revision;
  const initial = bounds();
  const width = innerWidth, height = innerHeight;
  let maximum = 0, resized = false;
  const sample = () => {
    if (innerWidth !== width || innerHeight !== height) resized = true;
    bounds().forEach((value, i) => { maximum = Math.max(maximum, Math.abs(value - initial[i])); });
  };

  receiver.classList.remove('playing');
  // Commit the removal so reselecting a channel starts fresh CSS animations.
  void receiver.offsetWidth;
  for (const other of buttons) other.setAttribute('aria-pressed', String(other === button));
  receiver.dataset.channel = button.dataset.station;
  frequency.textContent = button.querySelector('.channel-freq').firstChild.textContent.trim();
  receiver.classList.add('playing');
  const animations = receiver.getAnimations({subtree: true});
  let finished = false;
  Promise.allSettled(animations.map(animation => animation.finished)).then(() => { finished = true; });
  status.textContent = '受信中 · 位置を計測しています';
  drift.textContent = '…';
  do {
    await frame();
    if (revision !== run) return;
    sample();
  } while (!finished);
  await frame();
  if (revision !== run) return;
  sample();
  drift.textContent = resized ? '—' : String(Number(maximum.toFixed(3)));
  cls.textContent = monitor.supported ? monitor.cls.toFixed(4) : '未対応';
  let result = resized ? '画面サイズ変更 · 再生して再計測' : maximum > 0 ? '操作部の変位を検出' : '操作部の変位なし';
  if (monitor.supported) {
    try { monitor.assertBudget(0); }
    catch { result += ' / CLS 予算超過'; }
  }
  status.textContent = button.dataset.station.toUpperCase() + ' 受信完了 · ' + result + (reduced.matches ? '（モーション軽減）' : '');
}

const current = () => buttons.find(button => button.getAttribute('aria-pressed') === 'true');
for (const button of buttons) button.addEventListener('click', () => tune(button));
document.querySelector('#replay').addEventListener('click', () => tune(current()));
reduced.addEventListener('change', () => tune(current()));
cls.textContent = monitor.supported ? monitor.cls.toFixed(4) : '未対応';
tune(current());
