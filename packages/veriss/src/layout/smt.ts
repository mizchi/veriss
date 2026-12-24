import type { SerializedExpression } from './region.ts';
import type { SerializedRange } from './linear.ts';
// Shared encoding only. Contract predicates and CSS geometry are built separately.
export function rational(value: string): { n: bigint; d: bigint; } {
  if(typeof value!=='string' || value.length>128 || !/^-?\d+(?:\/[1-9]\d*)?$/.test(value)) throw new TypeError('Invalid exact layout rational');
  // In lowest terms, as linear.ts's arithmetic takes its operands (its shortcuts return one as it is).
  const [n,d='1']=value.split('/'),N=BigInt(n),D=BigInt(d);
  let a=N<0n ? -N : N,b=D;while(b) [a,b]=[b,a%b];
  return a>1n ? {n:N/a,d:D/a} : {n:N,d:D};
}
export function numeral(value: string): string {
  const {n,d}=rational(value),integer=n<0n ? `(- ${-n})` : String(n);
  return d===1n ? integer : `(/ ${integer} ${d})`;
}
export function affine(expr: SerializedExpression): string {
  const terms=[];
  for(const [coefficient,name] of [[expr.coefficient,'width'],[expr.heightCoefficient ?? '0','height']]) {
    const value=rational(coefficient);
    if(value.n) terms.push(value.n===value.d ? name : `(* ${numeral(coefficient)} ${name})`);
  }
  if(rational(expr.constant).n) terms.push(numeral(expr.constant));
  return !terms.length ? '0' : terms.length===1 ? terms[0] : `(+ ${terms.join(' ')})`;
}
export const and=(terms: string[]): string=>terms.length ? `(and ${terms.join(' ')})` : 'true';
export const or=(terms: string[]): string=>terms.length ? `(or ${terms.join(' ')})` : 'false';
export function interval(range: SerializedRange | null | undefined,variable: string): string[] {
  if(!range || typeof range.minInclusive!=='boolean' || typeof range.maxInclusive!=='boolean') throw new TypeError('Invalid layout interval');
  return [`(${range.minInclusive ? '>=' : '>'} ${variable} ${numeral(range.minExact)})`,`(${range.maxInclusive ? '<=' : '<'} ${variable} ${numeral(range.maxExact)})`];
}
export function region(row: any): string {
  const terms=interval(row.range,'width');
  if(row.heightRange) terms.push(...interval(row.heightRange,'height'));
  if(row.region) for(const constraint of row.region.constraints) {
    if(typeof constraint.strict!=='boolean') throw new TypeError('Invalid strict layout constraint');
    terms.push(`(${constraint.strict ? '>' : '>='} ${affine(constraint)} 0)`);
  }
  return and([...new Set(terms)]);
}
