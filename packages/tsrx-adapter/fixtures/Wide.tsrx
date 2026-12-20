export default function Wide({ compact }: { compact: boolean }) @{
  <section>
    <main class="page">
      <div class={compact ? 'bar' : 'bar wide'} />
    </main>
    <style>
      .page { display: grid; grid-template-columns: minmax(0, 1fr); }
      .bar { height: 40px; }
      .wide { width: 480px; }
    </style>
  </section>
}
