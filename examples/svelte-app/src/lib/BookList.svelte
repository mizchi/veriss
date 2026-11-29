<script>
  import BookCard from './BookCard.svelte';
  import EmptyState from './EmptyState.svelte';
  /** @type {{books: {id: number, title: string, author: string, tags: string[], read: boolean}[], ontoggle: (id: number) => void}} */
  let {books, ontoggle} = $props();
</script>

{#if books.length}
  <ul class="list" role="list">
    {#each books as book (book.id)}
      <li class="item">
        <BookCard title={book.title} author={book.author} tags={book.tags} read={book.read} ontoggle={() => ontoggle(book.id)} />
      </li>
    {/each}
  </ul>
{:else}
  <EmptyState />
{/if}

<style>
  .list { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; padding: 0; list-style: none; }
  .item { display: grid; min-width: 0; }
  @media (min-width: 640px) { .list { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  @media (min-width: 1024px) { .list { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
</style>
