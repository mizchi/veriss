<script>
  import {arrival} from './art.mjs';
  import {closure, loadMinutes} from './schedule.mjs';
  let {plans, lane, extra, via, onlane, onload} = $props();
</script>

<div class="switchboard">
  <div class="switch-head"><strong>{via}の分岐器</strong><span>橋の通行止 {arrival(closure.start)}–{arrival(closure.end)}</span></div>
  <div class="tracks" role="group" aria-label="分岐器">
    {#each ['bridge', 'bypass'] as id}
      {@const plan = plans[id]}
      <button type="button" class="track" data-anchor={'track-' + id} aria-pressed={lane === id} onclick={() => onlane(id)}>
        <i class:bypass={id === 'bypass'} aria-hidden="true"></i>
        <strong>{id === 'bridge' ? '可動橋' : '高架迂回'}</strong>
        <time>{arrival(plan.eta)}</time>
        <small>{plan.wait ? '開橋待ち ' + plan.wait + '分' : id === 'bridge' ? '待ち時間なし' : '常時通行可'}</small>
      </button>
    {/each}
  </div>
  <button type="button" class="load-order" aria-pressed={extra} data-anchor="extra-load" onclick={onload}>
    <span aria-hidden="true">{extra ? '☑' : '□'}</span> 追便を積む <small>経由地で ＋{loadMinutes}分</small>
  </button>
  <p class="replay-note">経由地を過ぎてから変更すると、分岐から再走します。</p>
</div>
