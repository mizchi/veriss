<!-- <style module>: :global(.dark) .toast depends on a class outside the component. -->
<script setup lang="ts">
defineProps<{ message: string }>();
</script>

<template>
  <div :class="$style.toast" role="status">
    <p>{{ message }}</p>
  </div>
</template>

<style module>
.toast {
  padding: 8px 12px;
  background: white;
  color: black;
}

:global(.dark) .toast {
  background: black;
  color: white;
}
</style>
