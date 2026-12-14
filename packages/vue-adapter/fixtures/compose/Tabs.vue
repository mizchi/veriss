<template>
  <div class="tabs">
    <button v-for="o in options" class="tab" type="button">{{ o }}</button>
  </div>
</template>

<style scoped>
.tabs { display: grid; grid-template-columns: minmax(0, 1fr); }
.tab { display: block; height: 20px; padding: 0; border: 0; }
</style>
