const names = 'calc|min|max|clamp|round|mod|rem|abs|sign|sin|cos|tan|asin|acos|atan|atan2|pow|sqrt|hypot|log|exp';
/** The name of a CSS math function. */
export const mathFunction: RegExp = new RegExp(`^(?:${names})$`, 'i');
/** The start of a call of one, anywhere in a value. */
export const mathStart: RegExp = new RegExp(`(?<![\\w-])(?:${names})\\(`, 'gi');
