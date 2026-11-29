<script setup>
defineEmits(['show-all']);
</script>

<!-- In place of the list when the filter has nothing: a centred message where the first card would start. -->
<template>
  <section class="empty" aria-live="polite">
    <h2 class="title">Nothing here</h2>
    <p class="row">No books match this filter.</p>
    <button class="button" type="button" @click="$emit('show-all')">Show all books</button>
  </section>
</template>

<style scoped>
  .empty { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; padding: 32px 16px; border: 1px dashed #8c959f; border-radius: 8px; text-align: center; }
  .title { font-size: 18px; line-height: 24px; font-weight: 700; }
  .row { color: #57606a; }
  .button { display: block; width: 160px; margin-inline: auto; min-height: 44px; padding: 8px 16px; border: 1px solid #1f6feb; border-radius: 6px; background: #fff; color: #0550ae; font-weight: 600; }
  .button:focus-visible { outline: 3px solid #0550ae; outline-offset: 2px; }
</style>
