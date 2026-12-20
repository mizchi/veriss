export default function Panel({ open, mode, items }: { open: boolean; mode: 'list' | 'grid' | 'none'; items: { id: string; title: string }[] }) @{
  <section class="panel">
    @if (open) {
      <h2 class="title">Open</h2>
    } @else {
      <p class="closed">Closed</p>
    }
    @switch (mode) {
      @case 'list': {
        <ul class="list">
          @for (const item of items; key item.id) {
            <li class="row">Item</li>
          } @empty {
            <li class="empty">No items</li>
          }
        </ul>
      }
      @case 'grid': {
        <div class="grid" data-veriss="max-length: 20">{items.length}</div>
      }
      @default: {
        <p class="none">Nothing</p>
      }
    }
    <button type="button" class={open ? 'on' : 'off'}>Toggle</button>
    <style>
      .title { font-size: 20px; }
      .list { display: grid; gap: 8px; }
      .row { padding: 4px; }
    </style>
  </section>
}
