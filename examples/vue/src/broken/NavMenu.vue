<!-- <style module>: .menu > .link, but the link sits in an <li>, not directly in the list. -->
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

.menu > .link {
  padding: 4px 8px;
}
</style>
