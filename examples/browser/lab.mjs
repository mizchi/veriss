import {fitFrames} from '../fit.mjs';
const panes = [...document.querySelectorAll('[data-reserve]')];
const play = document.querySelector('#play'), state = document.querySelector('#state');
const size = document.querySelector('fieldset');
const paint = () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
let sessions, packed, observer;

async function prepare(width) {
  observer?.disconnect();
  sessions = await Promise.all(panes.map(async pane => {
    const stage = pane.querySelector('.fit');
    const frame = document.createElement('iframe');
    frame.title = pane.querySelector('h2').textContent + 'の記事';
    frame.width = width; frame.height = 260;
    stage.dataset.width = width; stage.dataset.height = frame.height;
    for (const metric of pane.querySelectorAll('dd')) metric.textContent = '—';
    const loaded = new Promise((done, fail) => {
      frame.onload = done;
      frame.onerror = () => fail(new Error('フレームを読み込めませんでした'));
    });
    frame.src = 'frame.html';
    stage.replaceChildren(frame);
    await loaded;
    return frame.contentWindow.routeExample.prepare(pane.dataset.reserve === 'yes', packed);
  }));
  observer = fitFrames();
  await paint();
}
async function run(replay) {
  play.disabled = true; size.disabled = true;
  try {
    if (!packed) {
      const res = await fetch('route.json');
      if (!res.ok) throw new Error('プランを読み込めませんでした');
      packed = await res.json();
      document.querySelector('#packed-data').textContent = JSON.stringify(packed);
    }
    await prepare(document.querySelector('[name="width"]:checked').value);
    if (replay) {
      state.textContent = '読み込み中…「次の記事へ」の位置に注目してください。';
      await new Promise(done => setTimeout(done, 1000));
      for (const session of sessions) session.commit();
      await paint(); await paint();
      sessions.forEach((session, i) => {
        const {movement, cls, budget} = session.result();
        panes[i].querySelector('[data-move]').textContent = Number(movement.toFixed(2)) + ' px';
        panes[i].querySelector('[data-budget]').textContent = budget;
        panes[i].querySelector('[data-cls]').textContent = cls === null ? '未対応' : Number(cls.toFixed(4)).toString();
      });
      state.textContent = '表示完了。記事を表示した前後の位置を比較しました。';
      play.textContent = '↻ もう一度再生';
    } else {
      state.textContent = '読み込み前。「読み込みを再生」で記事が表示されます。';
      play.textContent = '▶ 読み込みを再生';
    }
  } catch (error) { state.textContent = '比較を準備できませんでした。' + error.message; }
  finally { play.disabled = false; size.disabled = false; }
}
play.addEventListener('click', () => run(true));
size.addEventListener('change', () => run(false));
run(false);
