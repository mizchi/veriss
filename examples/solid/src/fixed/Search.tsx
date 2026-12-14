import { Show } from 'solid-js';

export default function Search(props: { open: boolean }) {
  return (
    <form role="search" style={{ display: 'grid', 'grid-template-columns': 'minmax(0, 1fr) 64px', gap: '8px' }}>
      <Show when={props.open} fallback={<button type="button">Search</button>}>
        <input type="search" name="q" aria-label="Search" />
        <button type="submit">Go</button>
      </Show>
    </form>
  );
}
