import { style, styleVariants } from '@vanilla-extract/css';

export const bar = style({ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)' });
export const tool = styleVariants({ compact: { display: 'block', width: 120 }, full: { display: 'block', width: 640 } });
