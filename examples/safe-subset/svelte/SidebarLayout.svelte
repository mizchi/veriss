<script lang="ts">
  let { collapsed = false }: { collapsed?: boolean } = $props();
</script>

<div class="layout" class:collapsed data-veriss="host: fill">
  <aside class="side" aria-label="Sections"><a class="item" href="/overview">Overview</a></aside>
  <main class="main"><h1 class="h">Dashboard</h1></main>
</div>

<style>
  .layout {
    display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; box-sizing: border-box; padding: 16px;
    font-family: Roboto; font-size: 16px; line-height: 1.5; color: #18181b;
  }
  @media (min-width: 768px) {
    .layout { grid-template-columns: 240px minmax(0, 1fr); }
    .layout.collapsed { grid-template-columns: 64px minmax(0, 1fr); }
  }
  .side { display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; min-width: 0; overflow: hidden; }
  .item { display: block; padding: 8px; color: #1d4ed8; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .main { min-width: 0; }
  .h { margin: 0; font-size: 24px; line-height: 1.25; }
</style>
