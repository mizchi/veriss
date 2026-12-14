<script setup>
import Leaf from './Leaf.vue'
</script>

<template>
  <div class="page">
    <Leaf id="wide" />
    <Leaf v-show="shown" />
  </div>
</template>

<style scoped>
.page { display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; }
#wide { width: 600px; }
</style>
