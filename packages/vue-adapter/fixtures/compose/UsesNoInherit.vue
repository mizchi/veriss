<script setup>
import NoInherit from './NoInherit.vue'
import ClassProp from './ClassProp.vue'
</script>

<template>
  <div class="page">
    <NoInherit class="wide" />
    <ClassProp class="wide" />
  </div>
</template>

<style scoped>
.page { display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; }
.wide { width: 600px; }
</style>
