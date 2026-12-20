<script setup>
defineProps({ saved: { type: Boolean, default: false } });
</script>

<!-- The "Saved" message is in the flow: when it shows, it pushes the canvas down. -->
<template>
  <div class="editor">
    <p v-if="saved" class="toast" role="status">Saved</p>
    <div class="canvas" data-veriss="noshift: canvas; noshift-on: saved"></div>
  </div>
</template>

<style scoped>
  .editor { display: grid; grid-template-columns: minmax(0, 1fr); }
  .toast { padding: 8px; background: #e6f4ea; }
  .canvas { height: 320px; background: #fafafa; }
</style>
