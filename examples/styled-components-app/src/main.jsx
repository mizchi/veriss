import {createRoot} from 'react-dom/client';
import styled, {createGlobalStyle} from 'styled-components';

const Global = createGlobalStyle`
  *, ::before, ::after { box-sizing: border-box; margin: 0; }
  html { font: 16px/1.5 system-ui, sans-serif; color: #1f2328; background: #fff; }
  body { padding: 16px; }
`;
const Page = styled.main`display: grid; gap: 16px; max-width: 960px; margin: 0 auto;`;
const Header = styled.header`display: flex; align-items: center; justify-content: space-between; gap: 12px;`;
const Title = styled.h1`font-size: 24px; line-height: 32px; overflow-wrap: anywhere;`;
const Badge = styled.span`flex: none; padding: 2px 8px; border-radius: 999px; background: #0969da; color: #fff; font-size: 12px; line-height: 16px;`;
const Grid = styled.ul`display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 12px; padding: 0; list-style: none;`;
const Card = styled.li`display: grid; gap: 8px; padding: 12px; border: 1px solid #d0d7de; border-radius: 8px;`;
const CardTitle = styled.h2`font-size: 16px; line-height: 24px; overflow-wrap: anywhere;`;
const Button = styled.button`justify-self: start; min-height: 32px; padding: 4px 12px; border: 1px solid #1f2328; border-radius: 6px; background: #fff; color: #1f2328; font: inherit;`;
// The deliberate mistake: a fixed-width banner wider than a 320px viewport (minus the body's padding).
const Banner = styled.p`width: 360px; padding: 8px; background: #fff8c5; color: #1f2328;`;

const items = ['Static analysis', 'Every viewport width', 'Unknown is not success'];
function App() {
  return (<>
    <Global />
    <Page>
      <Header><Title>Reading list</Title><Badge>3 unread</Badge></Header>
      <Banner>Rendered by React, styled at run time.</Banner>
      <Grid>{items.map(item => <Card key={item}><CardTitle>{item}</CardTitle><Button type="button">Mark read</Button></Card>)}</Grid>
    </Page>
  </>);
}
createRoot(document.getElementById('root')).render(<App />);
