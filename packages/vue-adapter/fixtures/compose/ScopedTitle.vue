<script setup>
import Card from './Card.vue'
</script>

<template>
  <div class="list">
    <Card />
  </div>
</template>

<style scoped>
.list { display: grid; grid-template-columns: minmax(0, 1fr); }
.title { width: 600px; }
</style>
