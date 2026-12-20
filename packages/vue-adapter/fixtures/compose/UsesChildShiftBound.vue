<script setup>
import ChildShiftBound from './ChildShiftBound.vue'
</script>

<template>
  <div class="page">
    <ChildShiftBound />
  </div>
</template>

<style scoped>
.page { display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; }
</style>
