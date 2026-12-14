import { styled } from 'solid-styled-components';

const Card = styled('article')`display: block; max-width: 480px; padding: 16px;`;

export default function Plain() {
  return <Card><h2>Title</h2></Card>;
}
