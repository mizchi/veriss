<script>
  /** @type {{unread: number}} */
  let {unread} = $props();
</script>

<header class="header">
  <h1 class="title">Reading list</h1>
  <span class="badge" role="status" aria-label="{unread} unread" data-text-max-length="3" data-text-chars="0123456789">{unread}</span>
</header>

<style>
  .header { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding-bottom: 12px; border-bottom: 1px solid #e0e0e0; }
  .title { min-width: 0; font-size: 24px; line-height: 32px; }
  .badge { flex: none; padding: 2px 10px; border-radius: 999px; background: #1f4fd1; color: #ffffff; font-size: 14px; line-height: 20px; white-space: nowrap; }
</style>
