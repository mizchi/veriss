<script>
  import {onMount, tick} from 'svelte';
  import PrintAction from './PrintAction.svelte';
  import {plates, inks, arrival, drawPlate} from './art.mjs';
  import {createPressMonitor} from './monitor.mjs';

  const shelfKey = 'veriss.prism-press.proofs.v1';
  let root, canvas = $state();
  let plate = $state(plates[0]), ink = $state(inks[0]), edition = $state(0);
  let displaced = $state(false);
  let shelf = $state({}), notice = $state(''), monitor;
  let readings = $state({busy: false, drift: null, cls: null, target: '', sources: [], outline: null});
  const saved = $derived(shelf[plate.id] === ink.id);

  onMount(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(shelfKey));
      for (const p of plates) if (inks.some(k => k.id === stored?.[p.id])) shelf[p.id] = stored[p.id];
    } catch { /* The shelf still works for this session when storage is unavailable. */ }
    monitor = createPressMonitor(root, result => Object.assign(readings, result));
    return () => monitor.destroy();
  });
  $effect(() => { if (canvas) drawPlate(canvas, plate, ink); });
  async function change(action) {
    const finish = monitor?.begin();
    action();
    edition++;
    await tick();
    finish?.();
  }
  function select(p, k) {
    change(() => { plate = p; ink = k; notice = ''; });
  }
  function print() {
    change(() => {
      shelf[plate.id] = ink.id;
      try {
        localStorage.setItem(shelfKey, JSON.stringify(shelf));
        notice = plate.jp + 'の経路票を保存しました';
      } catch { notice = 'このタブに保存しました'; }
    });
  }
</script>

<div class="studio" bind:this={root}>
  <header class="mast"><div class="mast-inner">
    <a class="brand" href="./" aria-label="PRISM PRESS ホーム"><i aria-hidden="true"></i>PRISM PRESS</a>
    <a class="veriss-link" href="../">veriss 実行例 ↗</a>
  </div></header>

  <main>
    <div class="intro"><div><p class="eyebrow"><span class="registration" aria-hidden="true">⊕</span> NIGHT COURIER SERVICE</p>
    <h1>Night Dispatch<span>.</span></h1></div>
    <p class="intro-copy">今夜の配達便を選んで、<br>荷物の経路票を刷る。</p></div>

    <div class="workbench">
      <section class="easel" aria-label="経路票の校正">
        <div class="easel-bar"><span><b class="lamp"></b> LIVE PROOF</span><span>配達経路票</span></div>
        <div class="mat">
          <figure class="paper" data-anchor="poster" aria-label="配達経路票" style:--field={ink.field} style:--tint={ink.light}>
            <div class="impression">
              {#key plate.id}
                <div class="ticket-head">
                  <div class="ticket-id"><span>便名 ／ {plate.name.toUpperCase()}</span><b>{plate.number}</b></div>
                  <h2>{plate.mission}</h2>
                </div>
              {/key}
              <div class="route-map">
                <canvas width="1200" height="576" bind:this={canvas} aria-hidden="true"></canvas>
                {#key plate.id}{#each plate.stops as stop}
                  <span class="map-label" aria-hidden="true" style:left={plate.path[stop.vertex][0] / 6 + '%'} style:top={plate.path[stop.vertex][1] / 2.88 + '%'}>{stop.name}</span>
                {/each}{/key}
              </div>
              {#if edition > 0}{#key edition}<div class="fx" aria-hidden="true"><i class="fx-screen"></i><i class="fx-pass"></i></div>{/key}{/if}
            </div>
            <figcaption>
              {#key plate.id}
                <div class="itinerary-head"><strong>配達行程</strong><span>所要 <b>{plate.stops.at(-1).minutes}</b> 分</span></div>
                <ol class="stops" role="list">{#each plate.stops as stop, i}
                  <li><span class="stop-number" aria-hidden="true">{i+1}</span><b>{stop.name}</b><time>{arrival(stop.minutes)}</time></li>
                {/each}</ol>
              {/key}
            </figcaption>
          </figure>
        </div>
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
      </section>

      <div class="controls">
        <section aria-labelledby="plate-label"><div class="section-title"><span class="tag">01</span><h2 id="plate-label">配達便を選ぶ</h2><span class="term">ROUTE</span></div>
          <div class="plate-list">{#each plates as p}
            <button type="button" class="plate" aria-pressed={plate.id === p.id} data-plate={p.id} data-anchor={p.id} onclick={() => select(p, ink)}>
              <span class={'sigil ' + p.id} aria-hidden="true"></span><strong>{p.jp}</strong><small>{p.name.toUpperCase()}</small><span class="arrow" aria-hidden="true"></span>
            </button>{/each}</div>
        </section>
        <section aria-labelledby="ink-label"><div class="section-title"><span class="tag">02</span><h2 id="ink-label">インクを選ぶ</h2><span class="term">INK</span></div>
          <div class="inks">{#each inks as k}
            <button type="button" class="ink" aria-pressed={k.id === ink.id} data-ink={k.id} data-anchor={k.id} onclick={() => select(plate, k)}>
              <i style:--swatch={k.field} aria-hidden="true"></i>{k.name}
            </button>{/each}</div>
        </section>

        <section class="rack" aria-labelledby="shelf-title" data-anchor="shelf">
          <div class="shelf-title"><h2 id="shelf-title">刷り見本</h2><span>{Object.keys(shelf).length} / 3</span></div>
          <div class="proofs">{#each plates as p}
            {@const proofInk = inks.find(k => k.id === shelf[p.id])}
            <button type="button" disabled={!proofInk} class:filled={!!proofInk} style:--proof={proofInk?.field ?? 'transparent'}
              aria-label={proofInk ? p.jp + '・' + proofInk.name + ' の見本を開く' : p.jp + ' の見本なし'}
              onclick={() => proofInk && select(p, proofInk)}><b>{p.jp}</b> {proofInk ? proofInk.name : '—'}</button>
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
