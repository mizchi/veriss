<script lang="ts">
  let { invalid = false }: { invalid?: boolean } = $props();
</script>

<div class="field" data-veriss="host: fill 240px 480px">
  <label class="label" for="email">Email</label>
  <input class="input" id="email" type="email" aria-invalid={invalid ? "true" : "false"} aria-describedby="email-msg" />
  <p class="msg" id="email-msg" class:error={invalid} data-veriss="noshift: msg; noshift-on: invalid">
    {#if invalid}<span>Enter a valid address</span>{:else}<span>We never share it</span>{/if}
  </p>
</div>

<style>
  .field {
    display: grid; grid-template-columns: minmax(0, 1fr); row-gap: 4px;
    font-family: Roboto; font-size: 16px; line-height: 1.5; color: #18181b;
  }
  .label { font-weight: 500; }
  .input {
    box-sizing: border-box; width: 100%; height: 44px; padding: 0 12px; margin: 0;
    border: 1px solid #71717a; border-radius: 6px; font: inherit; color: inherit; background: #fff;
  }
  .input:focus-visible { outline: 2px solid #1d4ed8; outline-offset: 1px; }
  .msg { margin: 0; min-height: 21px; font-size: 14px; line-height: 1.5; color: #52525b; }
  .msg.error { color: #b91c1c; }
</style>
