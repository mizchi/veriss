<script setup>
import BookCard from './BookCard.vue';
defineProps({ books: { type: Array, default: () => [] } });
</script>

<!-- :deep() reaches into BookCard and restyles its title: BookCard's look now depends on who renders it. -->
<template>
  <ul class="list" role="list">
    <li v-for="book in books" :key="book.id" class="item">
      <BookCard class="card" :book="book" />
    </li>
  </ul>
</template>

<style scoped>
  .list { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; margin: 0; padding: 0; list-style: none; }
  .card { border: 1px solid #767676; }
  .list :deep(.title) { font-size: 20px; }
</style>
