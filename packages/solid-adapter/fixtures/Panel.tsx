import { Show, For, Switch, Match } from 'solid-js';

export default function Panel(props: { open: boolean; items: string[]; busy: boolean; failed: boolean }) {
  return (
    <section class="panel" classList={{ 'is-open': props.open, wide: false }} style={{ 'max-width': '480px', 'z-index': 1 }}>
      <h2 class="title">Settings</h2>
      <Show when={props.open} fallback={<p class="hint">Closed</p>}>
        <ul class="list">
          <For each={props.items} fallback={<li class="empty">Nothing yet</li>}>{(item) => <li class="item">{item}</li>}</For>
        </ul>
      </Show>
      <Switch fallback={<span class="status">Ready</span>}>
        <Match when={props.busy}><span class="status busy">Saving</span></Match>
        <Match when={props.failed}><span class="status error">Failed</span></Match>
      </Switch>
      <button type="button" class="save" disabled={props.busy} aria-busy={props.busy ? 'true' : 'false'} on:click={() => {}} onClick={() => {}} attr:data-kind="primary">Save</button>
    </section>
  );
}
