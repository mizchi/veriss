<script lang="ts">
  let { open = false }: { open?: boolean } = $props();
</script>

<!-- The page hosts this panel in a named native dialog, opened with showModal() to manage modality and focus. -->
{#if open}
  <div class="dialog" data-veriss="host: fill 288px 400px">
    <h2 class="title">Delete project</h2>
    <p class="body">This removes the project and its history. You cannot undo it.</p>
    <div class="actions">
      <button class="btn secondary" type="button"><span>Cancel</span></button>
      <button class="btn danger" type="button"><span>Delete</span></button>
    </div>
  </div>
{/if}

<style>
  .dialog { box-sizing: border-box; padding: 24px; border-radius: 12px; background: #fff; color: #18181b; font-family: Roboto; font-size: 16px; line-height: 24px; }
  .title { margin: 0 0 8px; font-size: 20px; line-height: 28px; font-weight: 700; }
  .body { margin: 0 0 24px; overflow-wrap: anywhere; }
  .actions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
  .btn { display: flex; align-items: center; box-sizing: border-box; min-width: 0; min-height: 44px; padding: 0 12px; margin: 0; border-radius: 8px; font: inherit; }
  .btn span { flex: 1 1 0; min-width: 0; text-align: center; }
  .secondary { border: 1px solid #71717a; background: #fff; color: #18181b; }
  .danger { border: 1px solid #b91c1c; background: #b91c1c; color: #fff; }
</style>
