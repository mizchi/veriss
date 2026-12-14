import { style } from '@vanilla-extract/css';

export const space = { sm: 8, lg: 16 } as const;
export const focusable = style({ ':focus-visible': { outline: '2px solid' } });
