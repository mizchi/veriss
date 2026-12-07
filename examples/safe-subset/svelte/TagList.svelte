<script lang="ts">
  let { tags = [] }: { tags?: string[] } = $props();
</script>

<ul class="tags" role="list" data-veriss="host: fit; items: 0..8">
  {#each tags as tag}
    <li class="tag">
      <span class="text" data-veriss="max-length: 16; lines: 1">{tag}</span>
      <button class="remove" type="button" aria-label="Remove">
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 2l8 8M10 2l-8 8" fill="none" stroke="currentColor"/></svg>
      </button>
    </li>
  {/each}
</ul>

<style>
  .tags { display: flex; flex-direction: row; flex-wrap: wrap; gap: 8px; padding: 0; margin: 0; list-style: none; }
  .tag {
    display: flex; align-items: center; gap: 4px; box-sizing: border-box; height: 32px; padding: 0 4px 0 12px;
    border-radius: 16px; background: #f4f4f5; color: #18181b; font-family: Roboto; font-size: 14px; line-height: 1.5;
  }
  .text { white-space: nowrap; }
  .remove {
    display: grid; place-items: center; flex: none; box-sizing: border-box; width: 24px; height: 24px; padding: 0; margin: 0;
    border: 0; border-radius: 12px; background: transparent; color: inherit; font: inherit;
  }
  .remove:focus-visible { outline: 2px solid #1d4ed8; }
</style>
