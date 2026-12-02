<script>
  import {onMount, tick} from 'svelte';
  import PrintAction from './PrintAction.svelte';
  import {plates, inks, drawPlate} from './art.mjs';
  import {createPressMonitor} from './monitor.mjs';

  const shelfKey = 'veriss.prism-press.proofs.v1';
  let root, canvas = $state();
  let plate = $state(plates[0]), ink = $state(inks[0]), edition = $state(0);
  let displaced = $state(false);
  let shelf = $state({}), notice = $state(''), monitor;
  let readings = $state({busy: false, drift: null, cls: null, target: '', sources: []});
  const saved = $derived(shelf[plate.id] === ink.id);

  onMount(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(shelfKey));
      for (const p of plates) if (inks.some(k => k.id === stored?.[p.id])) shelf[p.id] = stored[p.id];
    } catch { /* The shelf still works for this session when storage is unavailable. */ }
    monitor = createPressMonitor(root, result => Object.assign(readings, result));
    return () => monitor.destroy();
  });
  $effect(() => { if (canvas) drawPlate(canvas, plate.id, ink); });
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
        notice = plate.name + ' を保存しました';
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
    <div class="intro"><div><p class="eyebrow"><span class="registration" aria-hidden="true">⊕</span> SCREEN PRINTING STUDIO</p>
    <h1>Print Room<span>.</span></h1></div>
    <p class="intro-copy">版とインクを選んで、<br>自分のポスターを刷る。</p></div>

    <div class="workbench">
      <section class="easel" aria-label="ポスターのプレビュー" data-anchor="poster">
        <div class="easel-bar"><span><b class="lamp"></b> LIVE PROOF</span><span>版面プレビュー</span></div>
        <div class="mat">
          <div class="paper" style:--field={ink.field} style:--tint={ink.light}>
            <div class="impression" role="img" aria-label={plate.description + '、' + ink.name + ' のポスター'}>
              <div class="poster-grid"></div>
              <div class="paper-id"><b>PRISM<br>EDITIONS</b><span>P / {plate.number}</span></div>
              <div class="registration-lines"></div>
              <div class="orbital-ring"></div>
              <canvas width="1000" height="792" bind:this={canvas}></canvas>
              {#key plate.id}<strong class="poster-title">{plate.name}</strong>{/key}
              <div class="colophon"><span>形態研究 ／ {plate.jp}</span><span>PP—{plate.number} · {ink.name.toUpperCase()}</span></div>
              {#if edition > 0}{#key edition}<div class="fx" aria-hidden="true"><i class="fx-screen"></i><i class="fx-pass"></i></div>{/key}{/if}
            </div>
          </div>
        </div>
      </section>

      <div class="controls">
        <section aria-labelledby="plate-label"><div class="section-title"><span class="tag">01</span><h2 id="plate-label">版を選ぶ</h2><span class="term">PLATE</span></div>
          <div class="plate-list">{#each plates as p}
            <button type="button" class="plate" aria-pressed={plate.id === p.id} data-plate={p.id} data-anchor={p.id} onclick={() => select(p, ink)}>
              <span class={'sigil ' + p.id} aria-hidden="true"></span><strong>{p.name}</strong><small>{p.jp}</small><span class="arrow" aria-hidden="true"></span>
            </button>{/each}</div>
        </section>
        <section aria-labelledby="ink-label"><div class="section-title"><span class="tag">02</span><h2 id="ink-label">インクを選ぶ</h2><span class="term">INK</span></div>
          <div class="inks">{#each inks as k}
            <button type="button" class="ink" aria-pressed={k.id === ink.id} data-ink={k.id} data-anchor={k.id} onclick={() => select(plate, k)}>
              <i style:--swatch={k.field} aria-hidden="true"></i>{k.name}
            </button>{/each}</div>
        </section>
        <div id="print-command" class="output" class:displaced><PrintAction {saved} onprint={print}/>
          <p class="notice" role="status">{notice || '各版の最新の刷り見本を保存できます。'}</p>
        </div>
        <section class="rack" aria-labelledby="shelf-title" data-anchor="shelf">
          <div class="shelf-title"><h2 id="shelf-title">刷り見本</h2><span>{Object.keys(shelf).length} / 3</span></div>
          <div class="proofs">{#each plates as p}
            {@const proofInk = inks.find(k => k.id === shelf[p.id])}
            <button type="button" disabled={!proofInk} class:filled={!!proofInk} style:--proof={proofInk?.field ?? 'transparent'}
              aria-label={proofInk ? p.name + '・' + proofInk.name + ' の見本を開く' : p.name + ' の見本なし'}
              onclick={() => proofInk && select(p, proofInk)}><b>{p.number}</b> {proofInk ? proofInk.name : '—'}</button>
          {/each}</div>
        </section>
      </div>
    </div>
    <section class="inspection" aria-labelledby="check-title">
      <div class="check-title"><span class="registration" aria-hidden="true">⊕</span><h2 id="check-title">レイアウト検査</h2></div>
      <dl><div><dt>操作中の最大変位</dt><dd data-drift>{readings.busy ? '計測中' : readings.drift === null ? '未計測' : Number(readings.drift.toFixed(2)) + ' px'}</dd></div>
      <div><dt>ページの CLS</dt><dd data-cls>{readings.cls === null ? '未対応' : readings.cls.toFixed(4)}</dd></div></dl>
      <details><summary>検査範囲</summary><p>印刷ボタンの未保存・保存済みを veriss-svelte で解析し、装飾のキーフレームをビルド時に検査します。実行時は版面・操作部・見本棚の位置とサイズを各フレームで比較します。画面サイズが変わるとその測定は破棄します。CLS はブラウザーが報告した値です。</p>
        <button class="experiment" type="button" aria-pressed={displaced} onclick={() => change(() => { displaced = !displaced; })}>{displaced ? '印刷ボタンを元に戻す' : '反例を試す（印刷ボタンを 12 px 移動）'}</button>{#if readings.target}<p>最大変位の要素 <code data-drift-target>{readings.target}</code></p>{/if}
        {#if readings.sources.length}<p>直近の CLS で動いた要素 <code data-shift-source>{readings.sources.join('、')}</code></p>{/if}
      </details>
    </section>
  </main>
</div>
