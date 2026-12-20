export default function Search({ open }: { open: boolean }) @{
  <form role="search">
    @if (open) {
      <input type="search" name="q" aria-label="Search" />
    } @else {
      <button type="button">Search</button>
    }
  </form>
}
