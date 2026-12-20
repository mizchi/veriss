<script lang="ts">
  type Props = { label: 'Save' | 'Save changes' | 'Publish now'; busy?: boolean };
  let { label, busy = false }: Props = $props();
</script>

<button class="btn" type="button" data-veriss="host: fit" aria-busy={busy ? "true" : "false"}>
  <svg class="icon" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 8h12" stroke="currentColor" stroke-width="2"/></svg>
  <span class="label" data-veriss="lines: 1">{label}</span>
</button>

<style>
  .btn {
    display: inline-flex; align-items: center; gap: 8px;
    box-sizing: border-box; min-height: 44px; padding: 0 16px; margin: 0;
    border: 1px solid #1d4ed8; border-radius: 8px; background: #1d4ed8; color: #fff;
    font-family: Roboto; font-size: 16px; line-height: 1.25;
  }
  .btn:hover { background: #1e40af; }
  .btn:focus-visible { outline: 2px solid #1e3a8a; outline-offset: 2px; }
  .icon { flex: none; width: 16px; height: 16px; }
  .label { white-space: nowrap; }
</style>
