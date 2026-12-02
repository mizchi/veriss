<script>
  let { saved, onprint } = $props();
</script>

<div class="action">
  {#if saved}
    <button class="print" type="button" disabled data-anchor="print">刷り見本を保存済み ✓</button>
  {:else}
    <button class="print" type="button" onclick={onprint} data-anchor="print">この経路票を刷る ↗</button>
  {/if}
</div>

<style>
  .action { display: grid; grid-template-columns: minmax(0, 1fr); }
  .print {
    display: block;
    box-sizing: border-box;
    width: 100%;
    height: 52px;
    padding: 0 8px;
    margin: 0;
    border: 2px solid #211b29;
    background: #d9ff57;
    color: #211b29;
    font: bold 16px/24px sans-serif;
    text-align: center;
    cursor: pointer;
  }
  .print:disabled { background: #e5deef; cursor: default; }
</style>
