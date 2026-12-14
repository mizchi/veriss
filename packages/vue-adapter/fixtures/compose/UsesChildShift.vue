<script setup>
import ChildShift from './ChildShift.vue'
</script>

<template>
  <div class="page">
    <ChildShift />
  </div>
</template>

<style scoped>
.page { display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; }
</style>
