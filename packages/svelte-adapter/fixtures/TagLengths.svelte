<script>
  let { items = [], owner = '', code = '' } = $props();
</script>

<!-- Dynamic text bounded by max-length (data-veriss), inside {#each}: each bound is a search over every string of that
     length from its characters (printable ASCII by default). test/text-max-length.test.mjs pins this output. -->
<ul class="tags">
  {#each items as item}
    <li><span class="tag" data-veriss="max-length: 12">{item}</span></li>
  {/each}
</ul>
<p class="owner" data-veriss="lines: 1; max-length: 20; chars: 'abcdefghijklmnopqrstuvwxyz '">{owner}</p>
<p class="code" data-veriss="lines: 1; max-length: 4; chars: 'あいう'">{code}</p>

<style>
  .tags { display: flex; gap: 4px; list-style: none; padding: 0; margin: 0; }
  .tag { display: block; width: 120px; white-space: nowrap; font-family: Roboto; font-size: 14px; line-height: 20px; }
  .owner { width: 240px; font-family: Roboto; font-size: 1rem; line-height: 1.5; }
  .code { width: 80px; font-family: Roboto; font-size: 14px; line-height: 20px; }
</style>
