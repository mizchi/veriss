<script setup>
import BadContract from './BadContract.vue'
</script>

<template>
  <div class="page">
    <BadContract />
  </div>
</template>

<style scoped>
.page { display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; }
</style>
