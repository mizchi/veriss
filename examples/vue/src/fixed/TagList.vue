<script setup>
// Each tag is its own label, used as the v-for key: the labels must be unique (Vue warns on a duplicate key).
defineProps({ tags: { type: Array, default: () => [], validator: tags => new Set(tags).size === tags.length } });
</script>

<!-- A <ul> holds the <li>s (role="list" keeps its semantics in Safari with list-style: none), and aria-label names the icon button. -->
<template>
  <ul class="tags" role="list">
    <li v-for="tag in tags" :key="tag" class="tag">
      <span class="text">{{ tag }}</span>
      <button class="remove" type="button" aria-label="Remove tag"><svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 2l8 8M10 2l-8 8" fill="none" stroke="currentColor"/></svg></button>
    </li>
  </ul>
</template>

<style scoped>
  .tags { display: flex; flex-wrap: wrap; gap: 4px; margin: 0; padding: 0; list-style: none; }
  .tag { display: flex; align-items: center; gap: 4px; padding: 4px 8px; }
  .text { width: 96px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .remove { display: block; width: 24px; height: 24px; padding: 6px; border: 0; background: transparent; }
</style>
