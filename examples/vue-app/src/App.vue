<script setup>
import {computed, ref} from 'vue';
import AppHeader from './components/AppHeader.vue';
import AddForm from './components/AddForm.vue';
import FilterTabs from './components/FilterTabs.vue';
import BookList from './components/BookList.vue';
import EmptyState from './components/EmptyState.vue';
import {initialBooks} from './books.js';

const books = ref(initialBooks.map(b => ({...b})));
const filter = ref('all');
const unread = computed(() => books.value.filter(b => !b.read).length);
const visible = computed(() => books.value.filter(b => filter.value === 'all' || (filter.value === 'read') === b.read));
let nextId = books.value.length + 1;
const add = title => books.value.push({id: nextId++, title, author: 'Unknown author', tags: [], read: false});
const toggle = id => { const b = books.value.find(x => x.id === id); b.read = !b.read; };
</script>

<!-- The page: the controls hold still (noshift) whether the list or the empty state is below them. -->
<template>
  <main class="page">
    <div class="controls" data-veriss="noshift: controls">
      <AppHeader :unread="unread" />
      <AddForm @add="add" />
      <FilterTabs v-model="filter" />
    </div>
    <BookList v-if="visible.length" :books="visible" @toggle="toggle" />
    <EmptyState v-else @show-all="filter = 'all'" />
  </main>
</template>

<style scoped>
  .page { display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; gap: 24px; padding: 24px 0 48px; }
  .controls { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; }
</style>
