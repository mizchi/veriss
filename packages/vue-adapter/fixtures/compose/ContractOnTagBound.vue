<script setup>
import Card from './Card.vue'
</script>

<template>
  <div class="page">
    <Card :data-veriss="'noshift: c'" />
  </div>
</template>

<style scoped>
.page { display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; }
</style>
