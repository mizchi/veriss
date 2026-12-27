import {tokenize,tokenTypes as T} from 'css-tree/tokenizer';
import {mathFunction} from './math-functions.ts';
import type { Decl } from './types.ts';

const namePattern=/^--[A-Za-z_][\w-]*$/;
const defaults=new Set(['initial','inherit','unset','revert','revert-layer']);
const fail=(message: string,code='U_LAYOUT_VARIABLE')=>{throw Object.assign(new Error(message),{code});};
const limit=(message: string)=>fail(message,'U_LAYOUT_LIMIT');
export const customName=(name: string): boolean=>namePattern.test(name);

/** Parse token boundaries, including fallback edges; never replace raw substrings. */
export function variableValue(source: string): any {
  if(source.length>65536) limit('CSS variable value exceeds 65536 UTF-16 units');
  // space: white space (not a comment) is written before the token; read where a sign needs it (joined, below).
  const nodes: any[]=[],stack: any[]=[],references=new Set(),fallbackReferences=new Set();let current=nodes,count=0,space=false;
  tokenize(source,(type,start,end)=>{
    if(++count>4096) limit('CSS variable value exceeds 4096 tokens');
    if(type===T.WhiteSpace) space=true;
    if(type===T.WhiteSpace || type===T.Comment) return;
    if(type===T.BadString || type===T.BadUrl) fail('Malformed CSS variable value');
    const raw=source.slice(start,end);
    const close=type===T.Function || type===T.LeftParenthesis ? T.RightParenthesis : type===T.LeftSquareBracket ? T.RightSquareBracket : type===T.LeftCurlyBracket ? T.RightCurlyBracket : undefined;
    if(close) {
      if(stack.length>=32) limit('CSS variable function nesting exceeds 32');
      const node={raw,type,space,children:[],close:close===T.RightParenthesis ? ')' : close===T.RightSquareBracket ? ']' : '}'};
      current.push(node);stack.push({parent:current,node,close});current=node.children;
    } else if([T.RightParenthesis,T.RightSquareBracket,T.RightCurlyBracket].includes(type)) {
      const frame=stack.pop();if(!frame || frame.close!==type) fail('Unbalanced CSS variable value');
      const node=frame.node;current=frame.parent;
      if(node.type===T.Function && node.raw.slice(0,-1).toLowerCase()==='var') {
        const comma=node.children.findIndex((child: { type: number; raw: string; space: boolean })=>child.type===T.Comma),args=comma<0 ? node.children : node.children.slice(0,comma);
        if(args.length!==1 || args[0].type!==T.Ident || !customName(args[0].raw)) fail('var() requires an unescaped ASCII custom-property name');
        node.variable=args[0].raw;
        if(comma>=0) node.fallback=node.children.slice(comma+1);
      }
    } else current.push({type,raw,space});
    space=false;
  });
  if(stack.length) fail('Unbalanced CSS variable value');
  const collect=(nodes: any[],fallback=false)=>{for(const node of nodes) {
    if(node.variable) {references.add(node.variable);if(fallback) fallbackReferences.add(node.variable);if(node.fallback) collect(node.fallback,true);}
    else if(node.children) collect(node.children,fallback);
  }};
  collect(nodes);
  return {nodes,references:[...references],fallbackReferences:[...fallbackReferences]};
}

const wide=(nodes: any)=>nodes.length===1 && nodes[0].type===T.Ident && defaults.has(nodes[0].raw.toLowerCase()) ? nodes[0].raw.toLowerCase() : undefined;
const invalid=(message: string,code='U_LAYOUT_VARIABLE')=>({status:'invalid',message,code});
const missing=(name: string)=>invalid(`Custom property ${name} has the guaranteed-invalid value`);
function resolutionBudget(globalSpend: (n?: number)=>void=()=>{}) {
  let work=0;
  return (n=1)=>{work+=n;if(work>131072) limit('CSS variable resolution work limit exceeded');globalSpend(n);};
}
/** The tokens of a value, each {raw, space}: whether white space is before it once every var() is substituted. */
function evaluate(nodes: any[],lookup: any,spend: any): any {
  // reads: the names taken from the body's environment (inheritedEnvironment), also where the value is invalid there.
  const reads=new Set<string>(),read=(value: any)=>{for(const name of value.reads ?? []) reads.add(name);return value;},done=(value: any)=>reads.size ? {...value,reads:[...reads]} : value;
  const tokens: { raw: string; space: boolean }[]=[];let bytes=0,gap=false;
  const append=(values: any[],space: boolean)=>{
    // White space at the ends of a custom property or a fallback is not counted: only what is written around its var().
    gap||=space;
    if(!values.length) return;
    spend(values.length);bytes+=values.reduce((n,{raw})=>n+raw.length+1,0);
    if(tokens.length+values.length>4096 || bytes>65536) limit('CSS variable expansion exceeds 4096 tokens or 65536 UTF-16 units');
    tokens.push({raw:values[0].raw,space:gap},...values.slice(1));gap=false;
  };
  for(const node of nodes) {
    spend();
    if(node.variable) {
      let value=read(lookup(node.variable));
      if(value.status==='invalid' && node.fallback!==undefined) value=read(evaluate(node.fallback,lookup,spend));
      if(value.status!=='resolved') return done(value);
      append(value.tokens,node.space);
    } else if(node.children) {
      const children: { status: string; tokens: { raw: string; space: boolean }[] }=read(evaluate(node.children,lookup,spend));if(children.status!=='resolved') return done(children);
      append([node,...children.tokens,{raw:node.close,space:false}],node.space);
    } else append([node],node.space);
  }
  return done({status:'resolved',tokens});
}
/**
 * The tokens as text. + and − in a math function need white space on both sides, and the text has a space between any
 * two tokens, so a sign without them is Unknown here: calc(100%+var(--x)) is invalid, and browsers differ on
 * calc(100% +var(--x)).
 */
function joined(tokens: { raw: string; space: boolean }[]) {
  const open: boolean[]=[];let math=0;
  tokens.forEach(({raw,space}: any,i: number)=>{
    if(raw.endsWith('(')) {const name=mathFunction.test(raw.slice(0,-1));open.push(name);(math+=name as any);}
    else if(raw===')') math-=(open.pop() as any);
    else if(math && (raw==='+' || raw==='-') && !(space && tokens[i+1].space)) fail(`${raw} without white space on both sides in a math function is not evaluated`);
  });
  return tokens.map(({raw}: { raw: string })=>raw).join(' ').trim();
}

/** The dependency graph is local to one element and includes dormant fallbacks. */
function cycles(declarations: Map<string, Decl>,spend: (n?: number) => void) {
  let next=0;const stack: any[]=[],indices=new Map(),low=new Map(),active=new Set(),result=new Map();
  function visit(name: string) {
    spend();indices.set(name,next);low.set(name,next++);stack.push(name);active.add(name);
    for(const target of declarations.get(name)!.expression.references) {
      spend();
      if(!declarations.has(target)) continue;
      if(!indices.has(target)) {visit(target);low.set(name,Math.min(low.get(name),low.get(target)));}
      else if(active.has(target)) low.set(name,Math.min(low.get(name),indices.get(target)));
    }
    if(low.get(name)!==indices.get(name)) return;
    const members: string[]=[];let member;
    do {member=stack.pop();active.delete(member);members.push(member);} while(member!==name);
    if(members.length>1 || declarations.get(name)!.expression.references.includes(name)) {
      const conditional=members.some(member=>declarations.get(member)!.expression.fallbackReferences.some((target: string)=>members.includes(target)));
      for(const member of members) result.set(member,{members:members.toSorted(),conditional});
    }
  }
  for(const name of declarations.keys()) if(!indices.has(name)) visit(name);
  return result;
}

// key: what an environment resolves is fixed by its declarations (the objects), its parent's key, the registry and whether
// it is the root's. Environments made by separate style computations of the same element compare equal by it (the
// engine's style memo); the budget each one spends is not part of what it resolves.
const ids=new WeakMap<object, number>();let nextId=0;
const idOf=(value: Map<string, { syntax: string; inherits: boolean; initial: string | null }> | Decl)=>{let id=ids.get(value);if(id===undefined) ids.set(value,id=++nextId);return id;};
const none=(): string[]=>[];
const closed={closed:true,lookup:missing,key:'closed',names:none};
const external={closed:false,key:'external',names:none,lookup:(name: string)=>({status:'unknown',code:'U_LAYOUT_VARIABLE',message:`Cannot resolve inherited ${name}; provide the real ancestor chain starting at html`})};

/** Parent closures are immutable: inherited aliases cannot rebind to child vars. */
/**
 * registry: name → {inherits, initial} from @property (initial: the initial-value text, or null). A registered
 * property that does not inherit reads its initial value where it is not set; one that inherits reads it at the root.
 * initial, and (when it does not inherit) unset and revert give it too.
 */
export function variableEnvironment(declarations: Map<string, Decl>,parent: any,documentRoot: boolean,globalSpend: (n?: number)=>void=()=>{},registry: Map<string, { syntax: string; inherits: boolean; initial: string | null }>=new Map()): any {
  parent=documentRoot ? closed : parent ?? external;
  if(!declarations.size && !registry.size) return parent;
  if(declarations.size>256) limit('An element has more than 256 custom-property bindings');
  const spend=resolutionBudget(globalSpend);
  const cyclic=cycles(declarations,spend),cache=new Map();
  const registered=(name: string)=>registry.get(name);
  const initialOf=(name: string)=>{const r=registered(name);return !r || r.initial===null ? missing(name) : evaluate(variableValue(r.initial).nodes,missing,spend);};
  // The parent's value (inherit). At the root a registered property that is not set there has its initial value; a
  // value invalid at computed-value time stays the guaranteed-invalid value (measured in Chromium, Firefox and WebKit).
  const inherited=(name: string)=>registered(name) && documentRoot ? initialOf(name) : parent.lookup(name);
  function lookup(name: string) {
    spend();
    if(cache.has(name)) return cache.get(name);
    const r=registered(name);
    if(!declarations.has(name)) return r ? (r.inherits ? inherited(name) : initialOf(name)) : parent.lookup(name);
    const declaration=declarations.get(name),keyword=wide(declaration!.expression.nodes);
    let result;
    if(keyword==='revert-layer') result={status:'unknown',code:'U_LAYOUT_VARIABLE',message:'Custom-property revert-layer is outside the checked subset'};
    else if(keyword==='initial') result=initialOf(name);
    else if(r && !r.inherits && keyword!=='inherit' && keyword) result=initialOf(name);
    else if(keyword) result=inherited(name);
    else if(cyclic.has(name)) {
      const {members,conditional}=cyclic.get(name);
      result={status:conditional ? 'unknown' : 'invalid',code:'U_LAYOUT_VARIABLE_CYCLE',message:`CSS variable cycle${conditional ? ' through fallback is outside the portable subset' : ''}: ${members.join(', ')}`};
    }
    else {
      result=evaluate(declaration!.expression.nodes,lookup,spend);
      if(result.status==='resolved' && result.tokens.length===1 && defaults.has(result.tokens[0].raw.toLowerCase())) {
        const value=result.tokens[0].raw.toLowerCase(),reads=result.reads ?? [];
        result=value==='initial' ? initialOf(name) : value==='revert-layer' ? {status:'unknown',code:'U_LAYOUT_VARIABLE',message:'Custom-property revert-layer is outside the checked subset'} : r && !r.inherits && value!=='inherit' ? initialOf(name) : inherited(name);
        // (What gave the keyword was read too.)
        if(reads.length) result={...result,reads:[...new Set([...reads,...result.reads ?? []])]};
      }
    }
    cache.set(name,result);return result;
  }
  // (One line per environment from the root down: JSON never writes a raw line break, so the lines cannot run together.)
  const key=`${parent.key ?? `object:${idOf(parent)}`}\n${JSON.stringify([Boolean(documentRoot),idOf(registry),[...declarations].map(([name,declaration])=>[name,idOf(declaration)])])}`;
  // names: what an element from here up to the root (or the body, inheritedEnvironment) sets or registers.
  const names=(): string[]=>[...new Set<string>([...parent.names(),...declarations.keys(),...[...registry].filter(([,r])=>documentRoot || !r.inherits).map(([name])=>name)])];
  return {closed:parent.closed,lookup,key,names};
}

/**
 * The body's environment as the boxes in it inherit it: a value read through it carries the name (reads), so that what a
 * component takes from outside itself is told from what it sets (ADR-0031).
 */
export function inheritedEnvironment(environment: any): any {
  return {closed:environment.closed,key:`${environment.key}\ninherited`,names:none,bodyNames:environment.names,lookup:(name: string)=>({...environment.lookup(name),reads:[name]})};
}
/**
 * The value of a custom property in an environment as text, null where it is not set (or invalid at computed-value
 * time), false where it is not known; and the names it reads from the body.
 */
export function customValue(environment: any,name: string): { value: string | null | false; reads: string[] } {
  let found: any;
  try {found=environment.lookup(name);} catch {return {value:false,reads:[name]};}
  const reads=found.reads ?? [];
  if(found.status!=='resolved') return {value:found.status==='invalid' ? null : false,reads};
  // (Tokens with no white space between them that would read as one get a comment between them, as CSS serializes them.)
  const value=found.tokens.reduce((text: string,{raw,space}: { raw: string; space: boolean })=>text+(!text ? '' : space ? ' ' : /[\w-]$/.test(text) && /^[\w.%-]/.test(raw) ? '/**/' : '')+raw,'');
  return {value,reads};
}

/**
 * Substitute var() for one declaration. A guaranteed-invalid reference
 * (missing without fallback, initial, non-conditional cycle) returns
 * `{invalid}`: the declaration is invalid at computed-value time and the
 * caller treats it as unset. Undecidable lookups still throw (Unknown).
 */
export function substituteDeclaration(expression: any,environment: any,spend: (n?: number) => void): any {
  const value=evaluate(expression.nodes,environment.lookup,resolutionBudget(spend));
  const reads=value.reads ? {reads:value.reads} : {};
  if(value.status==='invalid') return {invalid:{code:value.code,message:value.message},...reads};
  if(value.status!=='resolved') fail(value.message,value.code);
  return {value:joined(value.tokens),...reads};
}

export function substituteVariables(expression: any,environment: any,spend: (n?: number) => void): string {
  const value=evaluate(expression.nodes,environment.lookup,resolutionBudget(spend));
  if(value.status!=='resolved') fail(value.message,value.code);
  // Whitespace preserves CSS tokens: Number(40) + Ident(px) is never Dimension(40px).
  return joined(value.tokens);
}
