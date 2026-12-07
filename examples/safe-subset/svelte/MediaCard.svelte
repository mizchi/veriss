<script lang="ts">
  let { title, wide = false }: { title: string; wide?: boolean } = $props();
</script>

<article class="card" class:wide data-veriss="host: fill 280px 640px">
  <img class="thumb" src="/thumb.png" width="320" height="180" alt="" />
  <div class="body">
    <h3 class="title" data-text-max-length="40">{title}</h3>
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
  .card.wide { grid-template-columns: 160px minmax(0, 1fr); column-gap: 16px; }
  .thumb { display: block; width: 100%; max-width: 100%; height: auto; aspect-ratio: 16 / 9; }
  .body { display: grid; grid-template-columns: minmax(0, 1fr); row-gap: 4px; min-width: 0; }
  .title { margin: 0; font-size: 18px; line-height: 1.4; overflow-wrap: anywhere; }
  .meta { margin: 0; font-size: 14px; line-height: 1.4; color: #52525b; }
</style>
