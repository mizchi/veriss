import { css } from 'solid-styled-components';

const GAP = '8px';

export default function Inline(props: { wide: boolean; size: 'sm' | 'lg' }) {
  return (
    <div class={css`display: grid; grid-template-columns: minmax(0, 1fr); gap: ${GAP};`}>
      <p class={`note ${css`
        width: ${props.wide ? '600px' : '100px'};
        &:hover { color: red; }
      `}`}>Saved</p>
      <span class={css`display: block; width: ${props.size === 'sm' ? 10 : 20}px;`}>y</span>
    </div>
  );
}
