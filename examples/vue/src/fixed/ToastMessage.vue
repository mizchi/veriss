<!-- <style module>: the dark look is a class of the module, toggled by a prop. -->
<script setup lang="ts">
defineProps<{ message: string; dark: boolean }>();
</script>

<template>
  <div :class="[$style.toast, { [$style.dark]: dark }]" role="status">
    <p>{{ message }}</p>
  </div>
</template>

<style module>
.toast {
  padding: 8px 12px;
  background: white;
  color: black;
}

.toast.dark {
  background: black;
  color: white;
}
</style>
