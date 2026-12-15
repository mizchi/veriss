import { style, styleVariants, globalStyle, createTheme } from '@vanilla-extract/css';
import { space, focusable } from './tokens.css';

const MAX = '480px';
export const [themeClass, vars] = createTheme({ color: { brand: 'blue' } });

export const root = style({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr)',
  gap: space.sm,
  maxWidth: MAX,
  '@media': { 'screen and (min-width: 768px)': { gap: space.lg } },
});

export const bar = style([focusable, {
  display: 'block',
  color: vars.color.brand,
  selectors: { [`${root} > &`]: { marginInline: 0 } },
}]);

export const width = styleVariants({ narrow: { width: 100 }, wide: [bar, { width: 600 }] });

globalStyle(`${root} > p`, { margin: 0 });
