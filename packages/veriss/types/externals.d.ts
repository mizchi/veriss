// css-tree ships no declarations: what the sources use of it.
declare module 'css-tree/tokenizer' {
  export function tokenize(source: string, onToken: (type: number, start: number, end: number) => void): void;
  export const tokenTypes: Record<string, number>;
}
declare module 'css-tree/utils' {
  export const ident: { encode(value: string): string; decode(value: string): string };
}
declare module 'css-tree/definition-syntax-data' {
  const data: any;
  export default data;
}
