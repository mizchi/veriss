<script setup>
defineProps({ saved: { type: Boolean, default: false } });
</script>

<!-- position: absolute lays the message over the canvas: the canvas keeps its place in both states. -->
<template>
  <div class="editor">
    <p v-if="saved" class="toast" role="status">Saved</p>
    <div class="canvas" data-veriss="noshift: canvas; noshift-on: saved"></div>
  </div>
</template>

<style scoped>
  .editor { position: relative; display: grid; grid-template-columns: minmax(0, 1fr); }
  .toast { position: absolute; top: 8px; right: 8px; width: 96px; padding: 8px; background: #e6f4ea; }
  .canvas { height: 320px; background: #fafafa; }
</style>
