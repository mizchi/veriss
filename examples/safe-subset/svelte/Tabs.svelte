<script lang="ts">
  let { selected = 'Overview' }: { selected?: 'Overview' | 'Activity' | 'Settings' } = $props();
</script>

<div class="tabs" role="tablist" aria-label="Project" data-veriss="host: fill">
  <button class="tab" role="tab" type="button" aria-selected={selected === 'Overview' ? 'true' : 'false'}><span>Overview</span></button>
  <button class="tab" role="tab" type="button" aria-selected={selected === 'Activity' ? 'true' : 'false'}><span>Activity</span></button>
  <button class="tab" role="tab" type="button" aria-selected={selected === 'Settings' ? 'true' : 'false'}><span>Settings</span></button>
</div>

<style>
  .tabs { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); box-sizing: border-box; margin: 0; padding: 0; border-bottom: 1px solid #a1a1aa; background: #fff; }
  .tab {
    display: flex; align-items: center; box-sizing: border-box; min-width: 0; min-height: 44px; padding: 0 8px; margin: 0;
    border-width: 0 0 2px; border-style: solid; border-color: transparent; background: #fff; color: #3f3f46; font-family: Roboto; font-size: 16px; font-weight: 400; line-height: 24px;
  }
  .tab span { flex: 1 1 0; min-width: 0; text-align: center; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .tab[aria-selected="true"] { border-bottom-color: #1d4ed8; color: #1d4ed8; }
  .tab:focus-visible { outline: 2px solid #1e3a8a; outline-offset: -2px; }
</style>
