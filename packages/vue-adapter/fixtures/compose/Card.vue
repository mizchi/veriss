<script setup>
defineProps({ title: String })
</script>

<template>
  <article class="root">
    <h2 class="title">{{ title }}</h2>
    <div class="bar"></div>
  </article>
</template>

<style scoped>
.root { display: grid; grid-template-columns: minmax(0, 1fr); }
.title { font-size: 16px; line-height: 24px; }
.bar { height: 10px; }
</style>
