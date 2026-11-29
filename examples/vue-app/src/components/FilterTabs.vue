<script setup>
const model = defineModel({type: String, default: 'all'});
const options = [{value: 'all', label: 'All'}, {value: 'unread', label: 'Unread'}, {value: 'read', label: 'Read'}];
</script>

<!-- A segmented control: three equal buttons in one row, the active one filled. -->
<template>
  <div class="tabs" role="group" aria-label="Filter">
    <button v-for="o in options" :key="o.value" class="tab" :class="{ active: model === o.value }" type="button" :aria-pressed="model === o.value ? 'true' : 'false'" @click="model = o.value">{{ o.label }}</button>
  </div>
</template>

<style scoped>
  .tabs { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); border: 1px solid #1f6feb; border-radius: 8px; overflow: hidden; background: #fff; }
  .tab { display: block; min-height: 44px; padding: 8px; border: 1px solid transparent; background: #fff; color: #0550ae; font-weight: 600; }
  .tab + .tab { border-left-color: #1f6feb; }
  .tab.active { background: #1f6feb; color: #fff; }
  /* Inside the button (the group clips what is outside): a navy band and a white line, visible on both fills. */
  .tab:focus-visible { outline: 2px solid #fff; outline-offset: -6px; box-shadow: inset 0 0 0 4px #0a3069; }
</style>
