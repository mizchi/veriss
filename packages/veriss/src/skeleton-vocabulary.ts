// Shared by the generator and the v1 wire format. Token positions and text are frozen for v1.
const color = 'var(--veriss-skeleton-color,#e4e7eb)';
export const baseStyle = ':host{all:initial!important;display:block!important;container-type:inline-size!important}div{position:relative;overflow:clip}';
export const partStyle: string = 'i{position:absolute;left:0;top:0;width:100%;background:' + color + '}';
export const emptyStyle: string = 'div{background:' + color + '}';
export const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
export const words: string[] = [
  baseStyle, partStyle, emptyStyle, '@media (', 'px <= width <= ', 'px <= height <= ', 'px) and (',
  'px){', 'i:nth-child(', '){', 'height:', 'width:', 'top:', 'left:', 'calc(', 'cqw', 'px',
  'vh', ' / ', ' + ', ' - ', 'div{', 'width', 'height', ' and (', 'n', 'div',
];
