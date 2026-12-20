export default function Search({ open }: { open: boolean }) @{
  <form role="search">
    @if (open) {
      <input type="search" name="q" />
    } @else {
      <button type="button">Search</button>
    }
  </form>
}
