<script setup>
import BookCard from './BookCard.vue';
defineProps({books: {type: Array, required: true}});
defineEmits(['toggle']);
</script>

<!-- 1 column, 2 from 640px, 3 from 1024px. class="card" lands on BookCard's root, which this rule may style. -->
<template>
  <ul class="grid" role="list">
    <li v-for="book in books" :key="book.id" class="item">
      <BookCard class="card" :book="book" @toggle="$emit('toggle', book.id)" />
    </li>
  </ul>
</template>

<style scoped>
  .grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; padding: 0; list-style: none; }
  .item { display: grid; grid-template-columns: minmax(0, 1fr); min-width: 0; }
  /* align-self: BookCard's own root rule does not set it, so the browser check can tell this rule reached the root. */
  .card { min-width: 0; align-self: stretch; }
  @media (min-width: 640px) { .grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  @media (min-width: 1024px) { .grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
</style>
