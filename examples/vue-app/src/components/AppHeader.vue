<script setup>
defineProps({unread: {type: Number, required: true}});
</script>

<!-- The title on the left, the unread count on the right, one line at every width. -->
<template>
  <header class="row">
    <h1 class="title">Reading list</h1>
    <p class="badge">{{ unread }} unread</p>
  </header>
</template>

<style scoped>
  .row { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
  .title { flex: 1 1 0%; min-width: 0; font-size: 24px; line-height: 32px; font-weight: 700; overflow-wrap: anywhere; }
  .badge { flex: 0 0 auto; padding: 2px 12px; border-radius: 999px; background: #1f6feb; color: #fff; font-size: 14px; line-height: 20px; font-weight: 600; white-space: nowrap; }
</style>
