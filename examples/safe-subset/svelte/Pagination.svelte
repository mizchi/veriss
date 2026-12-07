<script lang="ts">
  let { pages = [] }: { pages?: number[] } = $props();
</script>

<nav class="pager" aria-label="Pagination" data-veriss="host: fit">
  <a class="step" href="/prev" aria-label="Previous page"><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3L5 8l5 5" fill="none" stroke="currentColor" stroke-width="2"/></svg></a>
  <ul class="pages" role="list" data-veriss="items: 1..4">
    {#each pages as page}
      <li><a class="page" href="/"><span data-veriss="max-length: 3; chars: '0123456789'; lines: 1">{page}</span></a></li>
    {/each}
  </ul>
  <a class="step" href="/next" aria-label="Next page"><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3l5 5-5 5" fill="none" stroke="currentColor" stroke-width="2"/></svg></a>
</nav>

<style>
  .pager { display: flex; flex-direction: row; align-items: center; gap: 4px; margin: 0; padding: 0; font-family: Roboto; font-size: 16px; line-height: 20px; }
  .pages { display: flex; flex-direction: row; gap: 4px; margin: 0; padding: 0; list-style: none; }
  .step, .page { display: flex; align-items: center; justify-content: center; box-sizing: border-box; width: 44px; height: 44px; border: 1px solid #71717a; border-radius: 8px; color: #1d4ed8; background: #fff; }
  .page span { display: block; }
</style>
