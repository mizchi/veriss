<script>
  import {onMount, tick} from 'svelte';
  import PrintAction from './PrintAction.svelte';
  import {plates, inks, arrival, preparePlate} from './art.mjs';
  import {locateCourier, measurePath, moveCourier, routeMinute} from './trip.mjs';
  import {createPressMonitor} from './monitor.mjs';

  const shelfKey = 'veriss.prism-press.proofs.v1';
  let root, canvas = $state();
  let plate = $state(plates[0]), ink = $state(inks[0]), edition = $state(0);
  let stopIndex = $state(0), distance = $state(0), movement;
  const distances = $derived(measurePath(plate.path));
  const position = $derived(locateCourier(plate.path, distances, distance));
  const minute = $derived(routeMinute(plate.stops, distances, distance));
  const stop = $derived(plate.stops[stopIndex]);
  const depot = $derived(plate.path[plate.stops[0].vertex]);
  const arrived = $derived(distance === distances[stop.vertex]);
  const stamp = $derived(!arrived ? '配達中' : ['集荷済', '通過済', '配達済'][stopIndex]);
  const paint = $derived(canvas && preparePlate(canvas, plate, ink));
  let displaced = $state(false);
  let shelf = $state({}), notice = $state(''), monitor;
  let readings = $state({busy: false, drift: null, cls: null, target: '', sources: [], outline: null});
  const saved = $derived(shelf[plate.id]?.ink === ink.id && shelf[plate.id]?.stop === stopIndex);

  onMount(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(shelfKey));
      for (const p of plates) {
        const entry = stored?.[p.id];
        // Early proofs contained only an ink id; they start at the print shop.
        const proof = typeof entry === 'string' ? {ink: entry, stop: 0} : entry;
        if (inks.some(k => k.id === proof?.ink) && Number.isInteger(proof.stop) && p.stops[proof.stop]) shelf[p.id] = proof;
      }
    } catch { /* The shelf still works for this session when storage is unavailable. */ }
    monitor = createPressMonitor(root, result => Object.assign(readings, result));
    return () => { movement?.cancel(); monitor.destroy(); };
  });
  $effect(() => { paint?.(position); });
  async function change(action, strike = true) {
    const finish = monitor?.begin();
    action();
    if (strike) edition++;
    await tick();
    finish?.(movement?.finished);
  }
  function select(p, k, index = 0) {
    change(() => {
      movement?.cancel();
      plate = p;
      ink = k;
      stopIndex = index;
      distance = distances[p.stops[index].vertex];
      notice = '';
    });
  }
  function punch(index) {
    change(() => {
      movement?.cancel();
      stopIndex = index;
      notice = '';
      movement = moveCourier(distance, distances[plate.stops[index].vertex], value => { distance = value; });
    }, false);
  }
  function print() {
    change(() => {
      movement?.cancel();
      distance = distances[stop.vertex];
      shelf[plate.id] = {ink: ink.id, stop: stopIndex};
      try {
        localStorage.setItem(shelfKey, JSON.stringify(shelf));
        notice = plate.jp + 'の経路票を保存しました';
      } catch { notice = 'このタブに保存しました'; }
    });
  }
</script>

<div class="studio" bind:this={root} style:--field={ink.field} style:--tint={ink.light}>
  <header class="mast"><div class="mast-inner">
    <a class="brand" href="./" aria-label="PRISM PRESS ホーム"><i aria-hidden="true"></i>PRISM PRESS</a>
    <a class="veriss-link" href="../">veriss 実行例 ↗</a>
  </div></header>

  <main>
    <div class="intro"><div><p class="eyebrow"><span class="registration" aria-hidden="true">⊕</span> NIGHT COURIER SERVICE</p>
    <h1>Night Dispatch<span>.</span></h1></div>
    <p class="intro-copy">地図の標識で行き先を選び、<br>消印を押して荷物を運ぶ。</p></div>

    <div class="workbench">
      <section class="easel" aria-label="経路票の校正">
        <div class="easel-bar"><span><b class="lamp"></b> LIVE PROOF</span><span>配達経路票</span></div>
        <div class="mat">
          <figure class="paper" data-anchor="poster" aria-label="配達経路票">
            <div class="impression">
              {#key plate.id}
                <div class="ticket-head">
                  <div class="ticket-id"><span>便名 ／ {plate.name.toUpperCase()}</span><b>{plate.number}</b></div>
                  <h2>{plate.mission}</h2>
                </div>
              {/key}
              <div class="route-map">
                <canvas width="1200" height="576" data-courier data-vertex={position.vertex} bind:this={canvas} aria-hidden="true"></canvas>
                <span class="map-label" aria-hidden="true" style:left={depot[0] / 6 + '%'} style:top={depot[1] / 2.88 + '%'}>{plate.stops[0].name}</span>
                <div class="signs" role="group" aria-label="行き先標識">
                  {#each plates as p}
                    {@const end = p.path.at(-1)}
                    <button class="plate sign" type="button" data-plate={p.id} data-anchor={p.id}
                      aria-label={p.jp + 'を選ぶ'} aria-pressed={plate.id === p.id}
                      style:top={end[1] / 2.88 + '%'} style:left={end[0] / 6 + '%'} onclick={() => select(p, ink)}>
                      <span class="sign-ink"><small>{p.number} / {p.name.toUpperCase()}</small><strong class="terminus">{p.stops.at(-1).name}</strong></span>
                    </button>
                  {/each}
                </div>
                <div role="group" aria-label="地図の消印">
                  {#each plates as route}
                    {#each route.stops.slice(1) as stop, i}
                      {@const index = i + 1}
                      {@const [x, y] = route.path[stop.vertex]}
                      {@const terminus = index === route.stops.length - 1}
                      <button type="button" class="postmark" class:terminus-mark={terminus} class:off-route={route.id !== plate.id}
                        data-anchor={route.id + '-mark-' + index} data-next={index === stopIndex + 1}
                        aria-label={stop.name + (terminus ? 'の到着印を押す' : 'の消印を押す')} aria-pressed={stopIndex === index}
                        style:left={x / 6 + '%'} style:top={y / 2.88 + '%'} onclick={() => punch(index)}>
                        <span aria-hidden="true">{position.vertex >= stop.vertex ? '✓' : '○'}</span>
                        {terminus ? '到着印' : stop.name}
                      </button>
                    {/each}
                  {/each}
                </div>
              </div>
              {#if edition > 0}{#key edition}<div class="fx" aria-hidden="true"><i class="fx-screen"></i><i class="fx-pass"></i></div>{/key}{/if}
            </div>
            <figcaption>
              {#key plate.id}
                <div class="itinerary-head"><strong>時刻を打刻して試走</strong><span>所要 <b>{plate.stops.at(-1).minutes}</b> 分</span></div>
                <ol class="stops" role="list">{#each plate.stops as stop, i}
                  <li><button class="punch" type="button" data-anchor={'punch-' + i} data-punch={i}
                    data-visited={position.vertex >= stop.vertex} aria-pressed={stopIndex === i}
                    aria-label={arrival(stop.minutes) + ' ' + stop.name + 'を打刻'} onclick={() => punch(i)}>
                    <i class="hole" aria-hidden="true"></i><b>{stop.name}</b><time>{arrival(stop.minutes)}</time>
                  </button></li>
                {/each}</ol>
              {/key}
            </figcaption>
          </figure>
        </div>
      </section>

      <div class="controls">
        <section class="counterfoil" aria-label="配達控え">
          <div class="counter-head"><b>配達控え</b><span>DISPATCH / {plate.number}</span></div>
          <div class="counter-body">
            <time class="clock">{arrival(minute)}</time>
            <strong class="stamp" data-complete={arrived && stopIndex === 2}>{stamp}</strong>
          </div>
          <p class="dispatch-status" data-dispatch-status aria-live="polite">{arrived ? stop.name : stop.name + 'へ移動中'} · {stamp}</p>
        </section>
        <section aria-labelledby="ink-label"><div class="section-title"><h2 id="ink-label">刷り色</h2><span class="term">INK</span></div>
          <div class="inks">{#each inks as k}
            <button type="button" class="ink" aria-pressed={k.id === ink.id} data-ink={k.id} data-anchor={k.id} onclick={() => change(() => { ink = k; notice = ''; })}>
              <i style:--swatch={k.field} aria-hidden="true"></i>{k.name}
            </button>{/each}</div>
        </section>

        <div class="proof-action">
          <div id="print-command" class="output" class:displaced><PrintAction {saved} onprint={print}/>
            <p class="notice" role="status">{notice || '刷った経路票は見本棚から呼び戻せます。'}</p>
          </div>
          <section class="inspection" aria-labelledby="check-title">
            <h2 id="check-title">校正結果</h2>
            <dl>
              <div><dt>操作部の最大変位</dt><dd data-drift>{readings.busy ? '計測中' : readings.drift === null ? '未計測' : Number(readings.drift.toFixed(2)) + ' px'}</dd></div>
              <div><dt>ページの CLS</dt><dd data-cls>{readings.cls === null ? '未対応' : readings.cls.toFixed(4)}</dd></div>
            </dl>
            <button class="experiment" type="button" aria-pressed={displaced} onclick={() => change(() => { displaced = !displaced; })}>{displaced ? '印刷ボタンを元に戻す' : '反例を試す（印刷ボタンをずらす）'}</button>
            <p class="outline-key"><i aria-hidden="true"></i>操作前 <i aria-hidden="true"></i>最大変位時</p>
          </section>
        </div>
        <section class="rack" aria-labelledby="shelf-title" data-anchor="shelf">
          <div class="shelf-title"><h2 id="shelf-title">刷り見本</h2><span>{Object.keys(shelf).length} / 3</span></div>
          <div class="proofs">{#each plates as p}
            {@const proofInk = inks.find(k => k.id === shelf[p.id]?.ink)}
            <button type="button" disabled={!proofInk} class:filled={!!proofInk} style:--proof={proofInk?.field ?? 'transparent'}
              aria-label={proofInk ? p.jp + '・' + proofInk.name + ' の見本を開く' : p.jp + ' の見本なし'}
              onclick={() => proofInk && select(p, proofInk, shelf[p.id].stop)}><b>{p.jp}</b><span>{proofInk ? arrival(p.stops[shelf[p.id].stop].minutes) : '— : —'}</span></button>
          {/each}</div>
        </section>
        <details class="inspection-scope"><summary>検査範囲と対象要素</summary>
          <p>印刷ボタンの保存前後と装飾のキーフレームはビルド時に検査します。操作中は経路票・ボタン・見本棚の位置と大きさを各フレームで比較します。画面サイズの変更時は再計測が必要です。CLS はブラウザーが報告した値です。</p>
          <p>最大変位の要素 <code data-drift-target>{readings.target || '—'}</code></p>
          {#if readings.sources.length}<p>直近の CLS で動いた要素 <code data-shift-source>{readings.sources.join('、')}</code></p>{/if}
        </details>
      </div>
    </div>

  </main>
  {#if readings.outline}
    <div class="outlines" aria-hidden="true">
      {#each ['before', 'after'] as phase}
        {@const rect = readings.outline[phase]}
        <div data-outline={phase} style:left={rect[0] + 'px'} style:top={rect[1] + 'px'} style:width={rect[2] + 'px'} style:height={rect[3] + 'px'}></div>
      {/each}
    </div>
  {/if}
</div>
