<script setup>
import Active from './Active.vue'
</script>

<template>
  <div class="page">
    <Active v-if="show" />
    <div class="anchor" data-veriss="noshift: x"></div>
  </div>
</template>

<style scoped>
.page { display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; }
.anchor { height: 10px; }
</style>
