<!-- Every element is closed: the two <span>s are siblings in the flex row. -->
<template>
  <div class="meta">
    <span class="author">Ada Lovelace</span>
    <span class="date">28 Nov 2026</span>
  </div>
</template>

<style scoped>
  .meta { display: flex; flex-wrap: wrap; gap: 8px; font: 14px/20px Roboto, sans-serif; }
</style>
