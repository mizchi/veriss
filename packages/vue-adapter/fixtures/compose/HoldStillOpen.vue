<script setup>
import Tabs from './Tabs.vue'
</script>

<template>
  <div class="page">
    <Tabs />
    <p v-if="open" class="msg">Saved</p>
    <div class="controls" data-veriss="noshift: controls"></div>
  </div>
</template>

<style scoped>
.page { display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; }
.msg { height: 24px; }
.controls { height: 10px; }
</style>
