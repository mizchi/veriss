<!-- <style module>: .menu .link matches the link inside the list item. -->
<script setup lang="ts">
defineProps<{ links: { href: string; label: string }[] }>();
</script>

<template>
  <nav>
    <ul :class="$style.menu">
      <li v-for="link in links" :key="link.href">
        <a :class="$style.link" :href="link.href">{{ link.label }}</a>
      </li>
    </ul>
  </nav>
</template>

<style module>
.menu {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 0;
}

.menu .link {
  padding: 4px 8px;
}
</style>
