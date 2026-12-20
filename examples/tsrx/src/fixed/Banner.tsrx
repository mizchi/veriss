export default function Banner({ pinned }: { pinned: boolean }) @{
  <div>
    @if (pinned) {
      <aside class="banner">
        <p>Pinned announcement</p>
      </aside>
    }
    <style>
      .banner { max-width: 480px; padding: 12px; }
    </style>
  </div>
}
