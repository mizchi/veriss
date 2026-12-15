<script setup>
import Card from './Card.vue'
</script>

<template>
  <div class="list">
    <Card class="card" title="x" />
  </div>
</template>

<style scoped>
.list { display: grid; grid-template-columns: minmax(0, 1fr); }
.card { width: 600px; }
</style>
