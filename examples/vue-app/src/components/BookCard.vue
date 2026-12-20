<script setup>
defineProps({book: {type: Object, required: true}});
defineEmits(['toggle']);
</script>

<!-- Title (two lines, then an ellipsis), author (one line), tag chips that wrap, and the toggle pinned to the bottom. -->
<template>
  <article class="book" :class="{ read: book.read }">
    <h2 class="title">{{ book.title }}</h2>
    <p class="author">{{ book.author }}</p>
    <ul v-if="book.tags.length" class="tags" role="list">
      <li v-for="tag in book.tags" :key="tag" class="tag" data-veriss="max-length: 24">{{ tag }}</li>
    </ul>
    <div class="row">
      <button class="button" type="button" @click="$emit('toggle')"><template v-if="book.read">Mark unread</template><template v-else>Mark read</template></button>
    </div>
  </article>
</template>

<style scoped>
  .book { display: flex; flex-direction: column; gap: 8px; min-width: 0; padding: 16px; border: 1px solid #d0d7de; border-radius: 8px; background: #fff; color: #1f2328; }
  .book.read { background: #eef0f3; color: #57606a; }
  .title { display: -webkit-box; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; font-size: 18px; line-height: 24px; font-weight: 700; overflow-wrap: anywhere; }
  .author { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; line-height: 20px; }
  .tags { display: flex; flex-wrap: wrap; gap: 6px; padding: 0; list-style: none; }
  .tag { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding: 2px 8px; border-radius: 999px; background: #ddf4ff; color: #0a3069; font-size: 12px; line-height: 16px; }
  .row { display: flex; margin-top: auto; padding-top: 8px; }
  .button { min-height: 44px; padding: 8px 16px; border: 1px solid #6e7781; border-radius: 6px; background: #fff; color: #1f2328; font-weight: 600; }
  .button:focus-visible { outline: 3px solid #0550ae; outline-offset: 2px; }
</style>
