<script setup>
import Tabs from './Tabs.vue'
</script>

<template>
  <div class="page">
    <Tabs />
    <div class="controls" data-veriss="noshift: controls"></div>
  </div>
</template>

<style scoped>
.page { display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; }

.controls { height: 10px; }
</style>
