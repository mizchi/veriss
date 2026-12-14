<template>
  <article class="root">
    Lead
    <div class="bar"></div>
  </article>
</template>

<style scoped>
.root { display: grid; grid-template-columns: minmax(0, 1fr); }
.bar { width: 600px; height: 10px; }
</style>
