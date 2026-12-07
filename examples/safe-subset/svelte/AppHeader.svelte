<script lang="ts">
  let { signedIn = false }: { signedIn?: boolean } = $props();
</script>

<header class="header" data-veriss="host: fill">
  <a class="brand" href="/">Acme</a>
  <nav class="nav" aria-label="Main">
    <a class="link" href="/docs">Docs</a>
    <a class="link" href="/blog">Blog</a>
  </nav>
  {#if signedIn}
    <a class="action" href="/account"><span>Account</span></a>
  {:else}
    <a class="action" href="/login"><span>Sign in</span></a>
  {/if}
</header>

<style>
  .header {
    display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; column-gap: 16px;
    box-sizing: border-box; height: 56px; padding: 0 16px; margin: 0;
    background: #fff; color: #18181b; border-bottom: 1px solid #e4e4e7;
    font-family: Roboto; font-size: 16px; line-height: 1.5;
  }
  .brand { color: #18181b; font-weight: 700; text-decoration: none; }
  .nav { display: flex; flex-direction: row; gap: 16px; min-width: 0; overflow-x: auto; }
  .link { flex: none; color: #1d4ed8; }
  .action { display: flex; align-items: center; min-height: 44px; color: #1d4ed8; }
</style>
