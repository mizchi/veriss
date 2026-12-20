export default function Board({ open, mode, items }: { open: boolean; mode: 'list' | 'grid' | 'none'; items: { id: string; title: string }[] }) @{
  const heading = open ? 'Open' : 'Closed';
  <section class="board">
    @if (open) {
      <h2 class="title">{heading}</h2>
    } @else if (mode === 'none') {
      <p class="empty-board">Nothing here</p>
    } @else {
      <p class="closed">{heading}</p>
    }
    @switch (mode) {
      @case 'list': {
        <ol class="list">
          @for (const item of items; index i; key item.id) {
            <li class={i === 0 ? 'row first' : 'row'} data-index={i}>{i + 1}. {item.title}</li>
          } @empty {
            <li class="none">No items</li>
          }
        </ol>
      }
      @case 'grid': {
        <div class="grid">
          @for (const item of items; key item.id) {
            <article class="cell" aria-label={item.title}>{item.title}</article>
          }
        </div>
      }
      @default: {
        <p class="count">{items.length} items</p>
      }
    }
    <button type="button" class={open ? 'on' : 'off'} aria-expanded={open} disabled={mode === 'none'}>Toggle</button>
    <style>
      .title { font-size: 20px; }
      .list { display: grid; gap: 8px; }
      .row { padding: 4px; }
      .first { font-weight: bold; }
    </style>
  </section>
}
