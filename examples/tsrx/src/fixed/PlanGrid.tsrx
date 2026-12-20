export default function PlanGrid({ plans }: { plans: { id: string; name: string }[] }) @{
  <section>
    <ul class="grid" role="list">
      @for (const plan of plans) {
        <li>{plan.name}</li>
      } @empty {
        <li>No plans</li>
      }
    </ul>
    <style>
      .grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; padding: 0; list-style: none; }
    </style>
  </section>
}
