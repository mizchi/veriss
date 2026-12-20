<script setup>
import Tabs from './Tabs.vue'
</script>

<template>
  <div class="page">
    <Tabs />
    <template v-if="a"><div v-if="b" class="spacer"></div></template>
    <div class="anchor" data-veriss="noshift: x; noshift-on: a" :data-extra="b ? 'same' : 'same'"></div>
  </div>
</template>

<style scoped>
.page { display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; }
.spacer { height: 20px; }
.anchor { height: 10px; }
</style>
