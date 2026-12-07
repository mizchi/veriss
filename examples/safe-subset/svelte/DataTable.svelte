<script lang="ts">
  let { rows = [] }: { rows?: { name: string; role: 'Owner' | 'Editor' | 'Viewer' }[] } = $props();
</script>

<div class="wrap" data-veriss="host: fill">
  <table class="table">
    <thead>
      <tr><th class="h name" scope="col">Name</th><th class="h role" scope="col">Role</th></tr>
    </thead>
    <tbody data-veriss="items: 0..6">
      {#each rows as row}
        <tr><td class="c name"><span data-veriss="max-length: 16; lines: 2">{row.name}</span></td><td class="c role"><span>{#if row.role === 'Owner'}Owner{:else if row.role === 'Editor'}Editor{:else}Viewer{/if}</span></td></tr>
      {/each}
    </tbody>
  </table>
</div>

<style>
  .wrap { display: block; box-sizing: border-box; padding: 0; margin: 0; background: #fff; color: #18181b; font-family: Roboto; font-size: 14px; line-height: 21px; }
  .table { width: 100%; table-layout: fixed; border-collapse: separate; border-spacing: 0; }
  .name { width: 70%; }
  .role { width: 30%; }
  .h, .c { box-sizing: border-box; padding: 8px 12px; text-align: left; vertical-align: top; overflow-wrap: anywhere; }
  .h { font-weight: 700; border-bottom: 1px solid #71717a; }
  /* Two lines reserved in every row (lines: 2): the rows keep one height whatever the names are. */
  .c span { display: block; }
  .c.name span { min-height: 42px; }
</style>
