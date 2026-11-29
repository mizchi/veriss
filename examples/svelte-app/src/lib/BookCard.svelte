<script>
  /** @type {{title: string, author: string, tags: string[], read: boolean, ontoggle: () => void}} */
  let {title, author, tags, read, ontoggle} = $props();
</script>

<article class="card" class:read>
  <h2 class="title">{title}</h2>
  <p class="author">{author}</p>
  <ul class="tags" role="list">
    {#each tags as tag}
      <li class="tag" data-text-max-length="20" data-text-one-line>{tag}</li>
    {/each}
  </ul>
  <button class="button" type="button" onclick={ontoggle}>{#if read}Mark unread{:else}Mark read{/if}</button>
</article>

<style>
  .card { display: flex; flex-direction: column; gap: 8px; min-width: 0; padding: 16px; border: 1px solid #d0d0d0; border-radius: 8px; background: #ffffff; }
  .title { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; font-size: 18px; line-height: 24px; overflow-wrap: anywhere; }
  .author { overflow: hidden; color: #4a4a4a; font-size: 14px; line-height: 20px; white-space: nowrap; text-overflow: ellipsis; }
  .tags { display: flex; flex-wrap: wrap; gap: 6px; padding: 0; list-style: none; }
  .tag { padding: 0 8px; border-radius: 999px; background: #eef1f7; color: #2b3a55; font-size: 12px; line-height: 20px; }
  .button { align-self: flex-start; margin-top: auto; padding: 6px 12px; border: 1px solid #1f4fd1; border-radius: 6px; background: #ffffff; color: #1f4fd1; }
  .card.read { border-color: #e0e0e0; background: #f4f4f4; }
  .card.read .title, .card.read .author { color: #5c5c5c; }
</style>
