<!-- <style module>: the template reads the classes the module defines. -->
<script setup lang="ts">
defineProps<{ name: string; price: string }>();
</script>

<template>
  <article :class="$style.card">
    <h3 :class="$style.title">{{ name }}</h3>
    <p :class="$style.price">{{ price }}</p>
  </article>
</template>

<style module>
.card {
  display: grid;
  gap: 4px;
  padding: 12px;
}

.title {
  font-size: 1rem;
}

.price {
  font-weight: bold;
}
</style>
