<script lang="ts">
  type Filter = 'all' | 'unread' | 'read';
  interface Props {
    filter: Filter;
    onchange: (filter: Filter) => void;
  }
  let {filter, onchange}: Props = $props();
</script>

<div class="tabs" role="group" aria-label="Filter">
  <button class="tab" class:active={filter === 'all'} type="button" aria-pressed={filter === 'all' ? 'true' : 'false'} onclick={() => onchange('all')}>All</button>
  <button class="tab" class:active={filter === 'unread'} type="button" aria-pressed={filter === 'unread' ? 'true' : 'false'} onclick={() => onchange('unread')}>Unread</button>
  <button class="tab" class:active={filter === 'read'} type="button" aria-pressed={filter === 'read' ? 'true' : 'false'} onclick={() => onchange('read')}>Read</button>
</div>

<style>
  .tabs { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .tab { min-width: 0; padding: 8px 4px; overflow-wrap: anywhere; border: 1px solid #1f4fd1; background: #ffffff; color: #1f4fd1; }
  .tab + .tab { border-left-width: 0; }
  .tab:first-child { border-radius: 8px 0 0 8px; }
  .tab:last-child { border-radius: 0 8px 8px 0; }
  .tab.active { background: #1f4fd1; color: #ffffff; }
  .tab:focus-visible { position: relative; z-index: 1; outline: 3px solid #1a1a1a; outline-offset: 2px; }
</style>
