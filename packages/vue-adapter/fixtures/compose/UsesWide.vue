<script setup>
import WideCard from './WideCard.vue'
</script>

<template>
  <div class="list">
    <WideCard />
  </div>
</template>

<style scoped>
.list { display: grid; grid-template-columns: minmax(0, 1fr); }
</style>
