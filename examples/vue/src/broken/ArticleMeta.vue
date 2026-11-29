<!-- The byline of an article card. The author's <span> is never closed: the SFC does not build. -->
<template>
  <div class="meta">
    <span class="author">Ada Lovelace
    <span class="date">28 Nov 2026</span>
  </div>
</template>

<style scoped>
  .meta { display: flex; flex-wrap: wrap; gap: 8px; font: 14px/20px Roboto, sans-serif; }
</style>
