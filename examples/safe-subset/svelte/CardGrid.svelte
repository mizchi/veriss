<script lang="ts">
  let { cards = [] }: { cards?: string[] } = $props();
</script>

<ul class="grid" role="list" data-veriss="host: fill; items: 0..4">
  {#each cards as card}
    <li class="card"><h3 class="name" data-veriss="max-length: 20; lines: 3">{card}</h3><p class="meta">Updated today</p></li>
  {/each}
</ul>

<style>
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 16px; box-sizing: border-box; padding: 16px; margin: 0; list-style: none; font-family: Roboto; font-size: 14px; line-height: 20px; color: #18181b; background: #fff; }
  .card { display: grid; grid-template-columns: minmax(0, 1fr); row-gap: 4px; box-sizing: border-box; min-width: 0; padding: 16px; border: 1px solid #d4d4d8; border-radius: 12px; }
  .name { margin: 0; min-height: 67.2px; font-size: 16px; line-height: 1.4; overflow-wrap: anywhere; }
  .meta { margin: 0; color: #52525b; }
</style>
