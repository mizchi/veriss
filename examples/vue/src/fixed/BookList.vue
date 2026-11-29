<script setup>
import BookCard from './BookCard.vue';
defineProps({ books: { type: Array, default: () => [] } });
</script>

<!-- The title's size is BookCard's own (a size prop it styles itself); the list styles only the root it puts class="card" on. -->
<template>
  <ul class="list" role="list">
    <li v-for="book in books" :key="book.id" class="item">
      <BookCard class="card" :book="book" size="large" />
    </li>
  </ul>
</template>

<style scoped>
  .list { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; margin: 0; padding: 0; list-style: none; }
  .card { border: 1px solid #767676; }
</style>
