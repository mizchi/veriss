import { css, styled } from 'solid-styled-components';

const Page = styled('main')`display: grid; grid-template-columns: minmax(0, 1fr);`;
const Bar = styled('div')`height: 40px;`;
const wide = css`width: 480px;`;

export default function Wide(props: { compact: boolean }) {
  return (
    <Page>
      <Bar classList={{ [wide]: !props.compact }} />
    </Page>
  );
}
