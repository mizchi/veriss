import { For } from 'solid-js';
import { styled } from 'solid-styled-components';

const Grid = styled('ul')`
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
  padding: 0;
  list-style: none;
`;

export default function PlanGrid(props: { plans: { id: string; name: string }[] }) {
  return (
    <Grid role="list">
      <For each={props.plans}>{(plan) => <li>{plan.name}</li>}</For>
    </Grid>
  );
}
