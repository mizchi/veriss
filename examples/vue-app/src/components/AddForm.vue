<script setup>
import {ref} from 'vue';
const emit = defineEmits(['add']);
const title = ref('');
const submit = () => { const t = title.value.trim(); if (t) { emit('add', t); title.value = ''; } };
</script>

<!-- A visible label, the input taking the room left and the button: one row from 480px, the button underneath below. -->
<template>
  <form class="form" @submit.prevent="submit">
    <label class="label" for="add-title">Title</label>
    <div class="row">
      <input id="add-title" v-model="title" class="input" type="text" name="title" autocomplete="off">
      <button class="button" type="submit">Add</button>
    </div>
  </form>
</template>

<style scoped>
  .form { display: grid; grid-template-columns: minmax(0, 1fr); gap: 4px; }
  .label { font-weight: 600; }
  .row { display: grid; grid-template-columns: minmax(160px, 1fr); gap: 8px; }
  .input { display: block; width: 100%; height: 44px; padding: 8px 12px; border: 1px solid #6e7781; border-radius: 6px; background: #fff; color: #1f2328; }
  .button { display: block; min-width: 96px; min-height: 44px; padding: 8px 20px; border: 1px solid #1f6feb; border-radius: 6px; background: #1f6feb; color: #fff; font-weight: 600; }
  .input:focus-visible, .button:focus-visible { outline: 3px solid #0550ae; outline-offset: 2px; }
  @media (min-width: 480px) {
    .row { grid-template-columns: minmax(160px, 1fr) auto; }
  }
</style>
