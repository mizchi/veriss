<script setup>
import OpaqueProps from './OpaqueProps.vue'
import Leaf from './Leaf.vue'
const extra = { id: "wide" }
</script>

<template>
  <div class="page">
    <OpaqueProps class="wide" />
    <Leaf v-bind="extra" />
  </div>
</template>

<style scoped>
.page { display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; }
.wide { width: 600px; }
</style>
