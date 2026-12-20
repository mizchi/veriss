import { track } from 'isle';

export default function Steps({ steps }: { steps: { id: string; label: string }[] }) @{
  let current = track(0);
  <nav>
    <ol class="steps">
      @for (const step of steps; index i; key step.id) {
        <li class={i === 0 ? 'step first' : 'step'}>{step.label}</li>
      }
    </ol>
    <style>
      .steps { display: flex; gap: 8px; padding: 0; list-style: none; }
      .step { flex: 1 1 0; min-width: 0; }
      .first { max-width: 420px; font-weight: bold; }
    </style>
  </nav>
}
