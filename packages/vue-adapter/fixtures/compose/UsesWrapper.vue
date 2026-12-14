<script setup>
import Wrapper from './Wrapper.vue'
</script>

<template>
  <div class="page">
    <Wrapper class="wide" />
  </div>
</template>

<style scoped>
.page { display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; }
.wide { width: 600px; }
</style>
