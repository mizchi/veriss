<script lang="ts">
  let { signedIn = false }: { signedIn?: boolean } = $props();
</script>

<header class="header" data-veriss="host: fill">
  <a class="brand" href="/" aria-label="Acme home">
    <svg class="logo" width="72" height="24" viewBox="0 0 72 24" aria-hidden="true"><rect width="72" height="24" rx="4" fill="#18181b"/></svg>
  </a>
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
  /* No column takes its width from text: the logo and the action column are px wide, the nav takes the rest, and its links fit it at the narrowest width (an overflow that starts inside the range moves with the text). */
  .header {
    display: grid; grid-template-columns: 72px minmax(0, 1fr) 72px; align-items: center; column-gap: 16px;
    box-sizing: border-box; height: 56px; padding: 0 16px; margin: 0;
    background: #fff; color: #18181b; border-bottom: 1px solid #e4e4e7;
    font-family: Roboto; font-size: 16px; line-height: 1.5;
  }
  .brand { display: block; width: 72px; height: 24px; }
  .logo { display: block; width: 72px; height: 24px; }
  .nav { display: flex; flex-direction: row; gap: 16px; min-width: 0; overflow-x: auto; }
  .link { flex: none; color: #1d4ed8; }
  .action { display: flex; align-items: center; min-height: 44px; color: #1d4ed8; }
  /* The label fills the column and aligns its text to the end: no box takes the text's width. */
  .action span { flex: 1 1 0; min-width: 0; text-align: end; }
</style>
