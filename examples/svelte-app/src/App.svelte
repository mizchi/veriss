<script>
  import AppHeader from './lib/AppHeader.svelte';
  import AddForm from './lib/AddForm.svelte';
  import FilterTabs from './lib/FilterTabs.svelte';
  import BookList from './lib/BookList.svelte';
  import {initialBooks} from './books.js';

  let books = $state(initialBooks());
  let filter = $state('all');
  let nextId = 100;

  const unread = $derived(books.filter(b => !b.read).length);
  const visible = $derived(books.filter(b => filter === 'all' || (filter === 'read') === b.read));

  const add = title => books.push({id: nextId++, title, author: 'Unknown author', tags: [], read: false});
  const toggle = id => {
    const book = books.find(b => b.id === id);
    if (book) book.read = !book.read;
  };
</script>

<main class="app">
  <AppHeader {unread} />
  <AddForm onadd={add} />
  <FilterTabs {filter} onchange={f => (filter = f)} />
  <BookList books={visible} ontoggle={toggle} />
</main>

<style>
  .app { display: grid; gap: 16px; max-width: 1080px; margin-inline: auto; padding: 16px; }
</style>
