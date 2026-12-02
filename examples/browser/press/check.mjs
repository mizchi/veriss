import {analyzeSvelte} from 'veriss-svelte';

// The responsive controls column hosts this component. Use its available inline
// size as the analysis viewport, including the narrowest supported mobile host.
export const controlWidths = {min: 240, max: 720};
export function checkControls(component) {
  return analyzeSvelte(component, {
    pageCSS: '*{box-sizing:border-box;margin:0}html,body{display:grid;grid-template-columns:minmax(0,1fr)}',
    boxes: {'.print': {minInlineSize: 184, intrinsicBlockSize: 24}},
    viewport: {...controlWidths, height: {min: 400, max: 1200}},
  });
}
