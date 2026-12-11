<script lang="ts">
  let { trail = [] }: { trail?: string[] } = $props();
</script>

<nav class="crumbs" aria-label="Breadcrumb" data-veriss="host: fill">
  <ol class="list" role="list" data-veriss="items: 1..4">
    {#each trail as step}
      <li class="step"><a class="link" href="/"><span data-veriss="max-length: 16; lines: 1">{step}</span></a></li>
    {/each}
  </ol>
</nav>

<style>
  .crumbs { display: block; box-sizing: border-box; padding: 8px 16px; margin: 0; font-family: Roboto; font-size: 14px; line-height: 21px; color: #3f3f46; background: #fff; }
  .list { display: flex; flex-direction: row; flex-wrap: wrap; column-gap: 8px; row-gap: 4px; padding: 0; margin: 0; list-style: none; }
  .step { display: flex; align-items: center; min-width: 0; }
  /* A step of 16 characters fits one line from 320px; overflow-wrap: anywhere keeps a longer one inside the page. */
  .link { display: flex; align-items: center; min-width: 0; min-height: 24px; color: #1d4ed8; }
  .link span { display: block; min-width: 0; overflow-wrap: anywhere; }
</style>
