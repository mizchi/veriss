function Badge({ tone = 'plain', label }: { tone?: 'plain' | 'warn'; label: string }) {
  return <span class={tone === 'warn' ? 'badge warn' : 'badge'}>{label}</span>;
}

function Card({ title, first, open }: { title: string; first: boolean; open: boolean }) @{
  <article class={first ? 'card first' : 'card'}>
    <h3 class="name">{title}</h3>
    @if (open) {
      <Badge tone={first ? 'warn' : undefined} label="new" />
    } @else {
      <Badge label="old" />
    }
    <style>
      .card { padding: 8px; }
      .name { font-size: 16px; }
    </style>
  </article>
}

export default function Cards({ open, mode, items }: { open: boolean; mode: 'list' | 'none'; items: { id: string; title: string }[] }) @{
  <section class="cards">
    @switch (mode) {
      @case 'list': {
        @for (const item of items; index i; key item.id) {
          <Card title={item.title} first={i === 0} open={open} />
        } @empty {
          <p class="none">No cards</p>
        }
      }
    }
    <Badge tone={mode === 'none' ? 'warn' : 'plain'} label={open ? 'open' : 'closed'} />
    <style>
      .cards { display: grid; gap: 8px; }
    </style>
  </section>
}
