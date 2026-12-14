import { css } from 'solid-styled-components';

const banner = css`
  display: block;
  padding: 8px 12px;
`;
const pinned = css`
  max-width: 480px;
`;

export default function Banner(props: { message: string; pinned: boolean }) {
  return (
    <div class={banner} classList={{ [pinned]: props.pinned }}>
      <p>{props.message}</p>
    </div>
  );
}
