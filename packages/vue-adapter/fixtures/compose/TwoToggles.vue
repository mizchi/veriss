<script setup>
import Toggle from './Toggle.vue'
</script>

<template>
  <div class="page">
    <Toggle />
    <Toggle />
  </div>
</template>

<style scoped>
.page { display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; }
</style>
