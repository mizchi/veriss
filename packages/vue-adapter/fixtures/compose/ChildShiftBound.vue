<template>
  <div class="g">
    <p v-if="open" class="row">x</p>
    <div class="anchor" :data-veriss="'noshift: a'"></div>
  </div>
</template>

<style scoped>
.g { display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; }
.row { height: 24px; }
.anchor { height: 10px; }
</style>
