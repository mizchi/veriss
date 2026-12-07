<script lang="ts">
  let { title }: { title: string } = $props();
</script>

<article class="card" data-veriss="host: fill 300px 640px">
  <img class="thumb" src="/thumb.png" width="320" height="180" alt="" />
  <div class="body">
    <h3 class="title" data-veriss="max-length: 32; lines: 3">{title}</h3>
    <p class="meta">3 min read</p>
  </div>
</article>

<style>
  .card {
    display: grid; grid-template-columns: minmax(0, 1fr); row-gap: 12px;
    box-sizing: border-box; max-width: 100%; padding: 16px; margin: 0;
    border: 1px solid #d4d4d8; border-radius: 12px; background: #fff; color: #18181b;
    font-family: Roboto; font-size: 16px; line-height: 1.5;
  }
  .thumb { display: block; width: 100%; max-width: 100%; height: auto; aspect-ratio: 16 / 9; }
  .body { display: grid; grid-template-columns: minmax(0, 1fr); row-gap: 4px; min-width: 0; }
  /* Up to 32 characters take at most 3 lines from a 265.2px column: keep their height so nothing below moves. */
  .title { margin: 0; min-height: 75.6px; font-size: 18px; line-height: 1.4; overflow-wrap: anywhere; }
  .meta { margin: 0; font-size: 14px; line-height: 1.4; color: #52525b; }
</style>
