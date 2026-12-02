const {viewport, variants} = await (await fetch('results.json')).json();
const select = document.querySelector('#variant'), slider = document.querySelector('#width');
const witness = document.querySelector('#witness'), frames = [...document.querySelectorAll('iframe')];
slider.min = viewport.min;
slider.max = viewport.max;
const params = new URL(location.href).searchParams;
if (Object.hasOwn(variants,params.get('variant'))) select.value = params.get('variant');
if (params.has('width') && Number.isFinite(Number(params.get('width')))) slider.value = params.get('width');

function measure(frame) {
  const doc = frame.contentDocument, target = doc?.getElementById('save');
  if (!target) return;
  const rect = target.getBoundingClientRect(), edge = doc.querySelector('.toolbar').getBoundingClientRect().right;
  frame.closest('article').querySelector('.metrics-line').textContent =
    `保存の位置 (${rect.x}, ${rect.y}) · はみ出し ${Math.max(0, rect.right - edge)} px`;
}
function resize(frame) {
  const width = Number(slider.value), stage = frame.parentElement;
  const scale = Math.min(1,stage.clientWidth / width);
  frame.style.width = width + 'px';
  frame.style.height = viewport.height + 'px';
  frame.style.transform = `scale(${scale})`;
  stage.style.height = viewport.height * scale + 'px';
  measure(frame);
}
function render() {
  const data = variants[select.value], width = Number(slider.value);
  const src = select.value + '.html';
  if (frames[1].getAttribute('src') !== src) frames[1].src = src;
  document.querySelector('#value').textContent = width + ' px';
  const changed = data.changes.some(({range:r}) => (width > r.min || width === r.min && r.minInclusive) && (width < r.max || width === r.max && r.maxInclusive));
  const verdict = {verified:'収まる', violated:'はみ出しあり', unknown:'判定不能'};
  document.querySelector('#comparison').textContent = `${width}px での保存ボタンの矩形：${data.status === 'unknown' ? '判定不能' : changed ? '差あり' : '一致'}。全幅での配置検査：${verdict[data.layout]}。`;
  const items = data.changes.map(({range:r, fields}) => {
    const li = document.createElement('li');
    const names = {inlineStart:'横位置', blockStart:'縦位置', inlineSize:'幅', blockSize:'高さ', presence:'ボックスの有無'};
    li.textContent = `${r.minExact} ${r.minInclusive ? '≤' : '<'} 幅 ${r.maxInclusive ? '≤' : '<'} ${r.maxExact} px · ${fields.map(f => names[f]).join('・')}`;
    return li;
  });
  if (!items.length) { const li = document.createElement('li'); li.textContent = data.status === 'equal' ? '全幅で一致' : '判定不能'; items.push(li); }
  document.querySelector('#ranges').replaceChildren(...items);
  witness.disabled = !data.shots.length;
  witness.textContent = data.shots.length ? '反例の ' + data.shots[0].width + 'px へ' : '反例なし';
  for (const frame of frames) resize(frame);
  const url = new URL(location.href);
  url.searchParams.set('variant', select.value);
  url.searchParams.set('width', width);
  history.replaceState(null,'',url);
}
for (const frame of frames) {
  frame.addEventListener('load', () => measure(frame));
  new ResizeObserver(() => resize(frame)).observe(frame.parentElement);
}
for (const button of document.querySelectorAll('[data-width]')) button.onclick = () => { slider.value = button.dataset.width; render(); };
witness.onclick = () => { slider.value = variants[select.value].shots[0].width; render(); };
select.addEventListener('change',render);
slider.addEventListener('input',render);
render();
