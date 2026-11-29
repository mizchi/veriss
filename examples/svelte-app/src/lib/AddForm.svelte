<script>
  /** @type {{onadd: (title: string) => void}} */
  let {onadd} = $props();
  let title = $state('');

  const submit = event => {
    event.preventDefault();
    const t = title.trim();
    if (!t) return;
    onadd(t);
    title = '';
  };
</script>

<form class="form" onsubmit={submit}>
  <div class="row">
    <label class="label" for="new-title">Title</label>
    <input class="field" id="new-title" type="text" name="title" autocomplete="off" bind:value={title}>
  </div>
  <button class="button" type="submit">Add</button>
</form>

<style>
  /* Below 480px the button is a row of its own under the input; from 480px it is the third item on the row. */
  .form { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
  .row { display: grid; grid-template-columns: auto minmax(160px, 1fr); align-items: center; gap: 8px; }
  .label { font-weight: 600; }
  .field { display: block; width: 100%; height: 40px; min-width: 0; padding: 8px 10px; border: 1px solid #767676; border-radius: 6px; }
  .button { padding: 8px 16px; border: 1px solid transparent; border-radius: 6px; background: #1f4fd1; color: #ffffff; }
  @media (min-width: 480px) {
    .form { grid-template-columns: minmax(0, 1fr) auto; align-items: center; }
  }
</style>
