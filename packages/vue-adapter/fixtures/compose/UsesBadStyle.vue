<script setup>
import BadStyle from './BadStyle.vue'
</script>

<template>
  <div class="page">
    <BadStyle />
  </div>
</template>

<style scoped>
.page { display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; }
</style>
