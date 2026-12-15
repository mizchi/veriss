import { styled, css } from 'solid-styled-components';

const frame = css`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  &:hover { outline: 1px solid; }
`;

const Button = styled('button')<{ wide: boolean }>`
  display: block;
  width: ${(p) => (p.wide ? '600px' : '100px')};
`;

const Note = styled.p`
  margin: 0;
`;

export default function Card(props: { wide: boolean }) {
  return (
    <div class={frame}>
      <Button wide={props.wide} type="button">Go</Button>
      <Note>Saved</Note>
    </div>
  );
}
