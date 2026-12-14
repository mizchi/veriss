<script setup>
import Frag from './Frag.vue'
</script>

<template>
  <div class="page">
    <Frag class="wide" />
  </div>
</template>

<style scoped>
.page { display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; }
.wide { width: 600px; }
</style>
