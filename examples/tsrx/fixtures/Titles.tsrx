export default function Titles({ items, dense }: { items: { id: string; title: string }[]; dense: boolean }) @{
  <ol class={dense ? 'titles dense' : 'titles'}>
    @for (const item of items) {
      <li class="title">{item.title}</li>
    } @empty {
      <li class="none">No titles</li>
    }
    <style>.titles { display: grid; } .dense { gap: 0; }</style>
  </ol>
}
