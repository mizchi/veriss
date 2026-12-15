import { Show } from 'solid-js';
import { bar, tool } from './Toolbar.css';

export default function Toolbar(props: { full: boolean }) {
  return (
    <div class={bar}>
      <Show when={props.full} fallback={<span class={tool.compact} />}>
        <span class={tool.full} />
      </Show>
    </div>
  );
}
