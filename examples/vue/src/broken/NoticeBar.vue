<!-- A plain <style> (no scoped) is global CSS: .title here restyles every .title on the page. -->
<template>
  <aside class="notice">
    <h2 class="title">Maintenance on Sunday</h2>
  </aside>
</template>

<style>
  .notice { display: grid; grid-template-columns: minmax(0, 1fr); padding: 12px 16px; background: #fff8e1; }
  .title { margin: 0; font-size: 16px; }
</style>
