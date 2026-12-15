import { For } from 'solid-js';
import { styled } from 'solid-styled-components';

const Grid = styled('ul')`
  display: grid;
  grid-template-columns: repeat(3, 200px);
  gap: 16px;
  padding: 0;
  list-style: none;
`;

export default function PlanGrid(props: { plans: { id: string; name: string }[] }) {
  return (
    <Grid>
      <For each={props.plans}>{(plan) => <li>{plan.name}</li>}</For>
    </Grid>
  );
}
