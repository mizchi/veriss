import { Show, For, Switch, Match, Loading, Errored, Repeat } from 'solid-js';

export default function Panel(props: { open: boolean; wide: boolean; items: string[]; busy: boolean; failed: boolean}) {
  return (
    <section class={['panel', { open: props.open, 'is wide': props.wide }, ['framed']]}>
      <Show when={props.open} fallback={<p class="closed">closed</p>}>
        <ul class={{ list: true, empty: false }}>
          <For each={props.items} fallback={<li class="none">none</li>}>{(item) => <li class="item">{item}</li>}</For>
        </ul>
      </Show>
      <Switch fallback={<span class="idle" />}>
        <Match when={props.busy}><span class="busy" /></Match>
        <Match when={props.failed}><span class="failed" /></Match>
      </Switch>
      <Loading fallback={<b class="wait" />}>
        <i class="ready" />
      </Loading>
      <Errored fallback={<b class="error" />}>
        <ol><Repeat count={2}>{() => <li class="dot" />}</Repeat></ol>
      </Errored>
    </section>
  );
}
