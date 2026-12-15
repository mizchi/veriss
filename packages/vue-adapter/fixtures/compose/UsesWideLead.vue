<script setup>
import WideLead from './WideLead.vue'
</script>

<template>
  <div class="page">
    <WideLead />
  </div>
</template>

<style scoped>
.page { display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; }
</style>
