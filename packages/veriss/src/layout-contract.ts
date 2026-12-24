// Compile-time contracts. No CSS/parser/solver implementation is imported here.
import {q,exact,serializeRange} from './layout/linear.ts';
import {affine,and,or,interval,region} from './layout/smt.ts';
import {createLayoutModel,verifyLayoutModel} from './layout-z3.ts';
import {validatePositionedBindings,positionedObligations} from './layout/positioned-contract.ts';
import {layoutInstances,directInstances,localLayout,exposedRoots,scopeLayout,parentPlacements,boxKey} from './layout/composition.ts';
import {obligationModel as makeModel} from './layout/model.ts';
import {validateTargetMetadata} from './layout/target-metadata.ts';
import type {LayoutAffine,LayoutRange,LayoutSummary,LayoutScenarioIdentity,LayoutPosition,LayoutElement} from './layout-contracts.ts';
import type {LayoutModel,LayoutProof,LayoutSolverAPI} from './layout-z3.ts';
import type { SizeRow } from './layout/types.ts';

export type Frozen<T> = T extends object ? {readonly [K in keyof T]:Frozen<T[K]>} : T;
export interface LayoutSpaceBinding {readonly name:string;readonly selector:string}
export interface LayoutOverlayBinding {readonly selector:string;readonly within:string}
export interface ContractBase {
  component:string;
  /** Closed ranges for parent-allocated CSS px, not CSS declarations or viewport ranges. */
  requires:{inlineSize:{min:number;max:number};blockSize:{min:number;max:number}};
  ensures?:{inline:'fit';block:'fit'};
}
export type ContractInput=ContractBase & (
  {profile?:typeof SafeGrid.id;spaces?:never;overlays?:never} |
  {profile:typeof PositionedGrid.id;spaces:readonly LayoutSpaceBinding[];overlays:readonly LayoutOverlayBinding[]}
);
export type ContractIR=Frozen<{
  version:1;kind:'contract';component:string;
  requires:{inlineSize:LayoutRange;blockSize:LayoutRange};ensures:{inline:'fit';block:'fit'};
} & (
  {profile:typeof SafeGrid;spaces?:never;overlays?:never} |
  {profile:typeof PositionedGrid;spaces:LayoutSpaceBinding[];overlays:LayoutOverlayBinding[]}
)>;
export type LayoutIRBox=Frozen<LayoutScenarioIdentity & LayoutPosition & {
  box:string;path:string;range:LayoutRange;heightRange?:LayoutRange;region?:LayoutSummary['sizes'][number]['region'];
  boxSizing:'border-box'|'content-box';
  /** In-flow: Grid area. Explicit absolute: CSS-resolved used border rectangle. */
  allocated:{inline:LayoutAffine;block?:LayoutAffine};
  border:{inline:LayoutAffine;block?:LayoutAffine};
  content:{inline:LayoutAffine;block?:LayoutAffine};
  padding?:{inline:LayoutAffine;block?:LayoutAffine};
}>;
/** Trusted CSS extraction, constructed without a ContractIR; not a browser semantics proof. */
export type LayoutIR=Frozen<{
  version:1;kind:'layout';component:string;scope:LayoutSummary['scope'];cases:LayoutScenarioIdentity[];
  boxes:LayoutIRBox[];presence:LayoutSummary['policies'];checks:LayoutSummary['checks'];
  elements:LayoutElement[];
  errors:LayoutSummary['diagnostics'];diagnostics:LayoutSummary['diagnostics'];complete:boolean;assumptions:string[];
  bindings:NonNullable<LayoutSummary['layoutBindings']>;
}>;
/** Explicit native box path binding; v1 does not replace child bodies with summaries. */
export interface ChildLayoutBinding {readonly path:string;readonly contract:ContractIR}
export interface LayoutDependency {readonly component:string;readonly path:string}
export interface LayoutPlacementTransfer {
  readonly caller:string;readonly path:string;readonly cases:readonly LayoutScenarioIdentity[];readonly allocation:'used-border-box';
}
export type ObligationIR=Frozen<{
  version:1;kind:'obligation';contract:ContractIR;model:LayoutModel;
} & (
  {operation:'conformance';implementation:LayoutIR;children:ChildLayoutBinding[];coverage:LayoutModel;instance?:{path:string};dependencies?:LayoutDependency[];placementTransfers?:LayoutPlacementTransfer[]} |
  {operation:'refinement';previous:ContractIR}
)>;
export interface ContractProof {
  version:1;status:'verified'|'violated'|'unknown';operation:ObligationIR['operation'];contract:ContractIR;
  /** Coverage must verify before conformance is attempted. */
  coverage?:LayoutProof;proof:LayoutProof;
  instance?:{readonly path:string};
  dependencies?:readonly LayoutDependency[];
  placementTransfers?:readonly LayoutPlacementTransfer[];
}


const freeze=(value: any)=>{if(value && typeof value==='object') {Object.values(value).forEach(freeze);Object.freeze(value);}return value;};
const snapshot=(value: any)=>freeze(structuredClone(value));
export const SafeGrid: {
  readonly id:'safe-grid/1';readonly containers:'grid';readonly positioning:'in-flow';
  readonly boxSizing:'border-box';readonly geometry:'piecewise-affine';readonly overflowPolicies:readonly ['fit'];
}=freeze({id:'safe-grid/1',containers:'grid',positioning:'in-flow',boxSizing:'border-box',geometry:'piecewise-affine',overflowPolicies:['fit']});
export const PositionedGrid: Omit<typeof SafeGrid,'id'|'positioning'> & {readonly id:'positioned-grid/1';readonly positioning:'local-absolute'}=freeze({...SafeGrid,id:'positioned-grid/1',positioning:'local-absolute'});
const object=(value: any,keys: string[])=>value && typeof value==='object' && !Array.isArray(value) && Object.keys(value).every(key=>keys.includes(key));
const identity=(row: SizeRow)=>JSON.stringify([row.variant ?? null,row.scrollbarProfile ?? null]);
const metadata=(row: SizeRow)=>({box:row.box,path:row.path,...(row.variant!==undefined ? {variant:row.variant} : {}),...(row.scrollbarProfile!==undefined ? {scrollbarProfile:row.scrollbarProfile} : {})});
const unknown=(code: string,message: string)=>({code,severity:'unknown',message});

function range(input: any) {
  if(!object(input,['min','max']) || ![input.min,input.max].every(v=>typeof v==='number' && Number.isFinite(v) && v>=0 && v<=1_000_000) || input.min>input.max) throw new TypeError('Invalid nonempty layout contract interval');
  return serializeRange({min:q(input.min),max:q(input.max),minInclusive:true,maxInclusive:true});
}
export function createContractIR(input: ContractInput): ContractIR {
  if(!object(input,['component','profile','requires','ensures','spaces','overlays']) || typeof input.component!=='string' || !/^[A-Z][A-Za-z0-9_]{0,127}$/.test(input.component) ||
    input.profile!==undefined && ![SafeGrid.id,PositionedGrid.id].includes(input.profile) || !object(input.requires,['inlineSize','blockSize']) ||
    input.ensures!==undefined && (!object(input.ensures,['inline','block']) || input.ensures.inline!=='fit' || input.ensures.block!=='fit')) throw new TypeError('Invalid closed layout contract grammar');
  const positioned=input.profile===PositionedGrid.id;
  if(positioned) validatePositionedBindings(input.spaces,input.overlays);
  else if(input.spaces!==undefined || input.overlays!==undefined) throw new TypeError('SafeGrid has no space/overlay bindings');
  return snapshot({version:1,kind:'contract',component:input.component,profile:positioned ? PositionedGrid : SafeGrid,
    ...(positioned ? {spaces:input.spaces,overlays:input.overlays} : {}),
    requires:{inlineSize:range(input.requires.inlineSize),blockSize:range(input.requires.blockSize)},ensures:{inline:'fit',block:'fit'}});
}

/** Extract implementation facts without consulting a ContractIR. */
// options.pageScroll: accept the document root's block check that is waived only because the viewport scrolls (a page
// taller than the viewport). Geometry at scroll position 0 does not depend on it; a component contract (the default)
// still requires the root to fit.
/** options.pageScroll: accept the document root's block check that is waived only because the viewport scrolls. */
export function createLayoutIR(report: LayoutSummary,options: {pageScroll?:boolean}={}): LayoutIR {
  createLayoutModel(report); // Validate the existing exact SMT boundary too.
  if(!Array.isArray(report.sizes) || !Array.isArray(report.policies) || report.elements!==undefined && !Array.isArray(report.elements) || report.sizes.length+report.checks.length+report.policies.length+(report.elements?.length ?? 0)>32768) throw new TypeError('Invalid layout fact count');
  for(const element of report.elements ?? []) validateTargetMetadata(element);
  const diagnostics=report.diagnostics.filter(d=>d.severity==='unknown');
  if(report.scope.axis!=='both' || !report.scope.blockSizing) diagnostics.push(unknown('U_LAYOUT_AXES','SafeGrid contracts require both dimensions') as any);
  const weakened=[...report.policies.filter(row=>row.overflow!=='fit'),...report.checks.filter(row=>!row.enforced && !(options.pageScroll && row.pageScroll))];
  if(weakened.length) {
    const named=[...new Set(weakened.map(row=>row.box))].slice(0,3).join(', ');
    diagnostics.push(unknown('U_LAYOUT_PROFILE',`safe-grid/1 cannot import weakened overflow policies: ${named}${weakened.length>3 ? ', …' : ''} may outgrow its box (an overflow policy, or a fit check the layout waived)${weakened.some((row)=>(row as any).pageScroll) ? '; the document root outgrowing the viewport is the page scroll, accepted by noshift/1' : ''}`) as any);
  }
  const variants=report.structure?.variants.map(({id})=>({variant:id})) ?? [{}];
  const platforms=report.scope.scrollbarProfiles?.map(({name})=>({scrollbarProfile:name})) ?? [{}];
  const cases=variants.flatMap(variant=>platforms.map(platform=>({...variant,...platform})));
  if(!cases.length || cases.length>2048) diagnostics.push(unknown('U_LAYOUT_COVERAGE','No complete finite layout cases') as any);
  // Unknown structural analysis can contain a diagnostic placeholder tree.
  // It is not an implementation case and must not become geometry evidence.
  const boxes=(cases.length ? report.sizes : []).map((row: any)=>({...metadata(row),range:row.range,heightRange:row.heightRange,region:row.region,boxSizing:row.boxSizing,
    ...(row.rect ? {rect:row.rect} : {}),
    ...(row.layoutRect !== undefined ? {layoutRect:row.layoutRect} : {}),
    ...(row.position ? {position:row.position} : {}),...(row.origin ? {origin:row.origin,containingBlock:row.containingBlock} : {}),
    ...(row.paddingInlineSize ? {padding:{inline:row.paddingInlineSize,...(row.paddingBlockSize ? {block:row.paddingBlockSize} : {})}} : {}),
    allocated:{inline:row.allocatedInlineSize,...(row.allocatedBlockSize ? {block:row.allocatedBlockSize} : {})},
    border:{inline:row.inlineSize,...(row.blockSize ? {block:row.blockSize} : {})},
    content:{inline:row.contentInlineSize,...(row.contentBlockSize ? {block:row.contentBlockSize} : {})}}));
  return snapshot({version:1,kind:'layout',component:report.component,scope:report.scope,cases,boxes,presence:cases.length ? report.policies : [],
    checks:cases.length ? report.checks : [],errors:cases.length ? report.diagnostics.filter(d=>d.severity==='error' && !d.witness) : [],
    elements:cases.length ? report.elements ?? [] : [],
    bindings:cases.length ? report.layoutBindings ?? [] : [],
    complete:!report.diagnostics.some(d=>d.severity==='unknown') && report.structure?.complete!==false && !diagnostics.length,diagnostics,assumptions:report.assumptions});
}

function validateContract(contract: any) {
  const expected=contract?.profile?.id===PositionedGrid.id ? PositionedGrid : SafeGrid;
  const validProfile=object(contract?.profile,Object.keys(expected)) && Object.entries(expected).every(([key,value])=>Array.isArray(value) ?
    Array.isArray(contract.profile[key]) && contract.profile[key].length===value.length && value.every((entry,i)=>contract.profile[key][i]===entry) : contract.profile[key]===value);
  if(!object(contract,['version','kind','component','profile','requires','ensures',...(expected===PositionedGrid ? ['spaces','overlays'] : [])]) || contract.kind!=='contract' || contract.version!==1 || !validProfile ||
    !object(contract.requires,['inlineSize','blockSize']) || !object(contract.ensures,['inline','block']) || contract.ensures.inline!=='fit' || contract.ensures.block!=='fit') throw new TypeError('Invalid ContractIR');
  for(const key of ['inlineSize','blockSize']) {
    const value=contract.requires[key],canonical: any=range({min:value?.min,max:value?.max});
    if(!object(value,Object.keys(canonical)) || Object.keys(canonical).some(key=>canonical[key]!==value[key])) throw new TypeError('Invalid ContractIR interval');
  }
  if(expected===PositionedGrid) validatePositionedBindings(contract.spaces,contract.overlays);
}
function requires(contract: any,inputs: any) {
  return and([...interval(contract.requires.inlineSize,affine(inputs.inline)),...interval(contract.requires.blockSize,affine(inputs.block))]);
}
const fullBox=(box: any)=>box.border.inline && box.border.block && box.content.inline && box.content.block && box.allocated.inline && ['static','relative','absolute'].includes(box.position);
export function createObligationIR(contract: ContractIR,implementation: LayoutIR,options: {children?:readonly ChildLayoutBinding[]}={}): ObligationIR {
  if(!object(options,['children'])) throw new TypeError('Invalid conformance options');
  return conformance(contract,implementation,{children:options.children,requested:true});
}
function conformance(contract: any,implementation: any,{children=[],path=contract.component,instance=false,context=implementation,depth=0,transfer=true,requested=false}: any={}): any {
  if(depth>64) throw new RangeError('Layout composition depth limit exceeded');
  validateContract(contract);
  if(implementation?.kind!=='layout' || implementation.version!==1 || implementation.component!==contract.component) throw new TypeError('Contract and implementation component must match');
  if(!Array.isArray(implementation.cases) || !implementation.cases.length && implementation.complete || implementation.cases.length>2048 || new Set(implementation.cases.map(identity)).size!==implementation.cases.length) throw new TypeError('Invalid LayoutIR cases');
  if(['boxes','presence','checks','errors','elements'].some(key=>!Array.isArray(implementation[key])) || ['boxes','presence','checks','errors','elements'].reduce((n,key)=>n+implementation[key].length,0)>32768) throw new TypeError('Invalid LayoutIR fact count');
  if(!Array.isArray(children) || children.length>256) throw new TypeError('Invalid child contract bindings');
  if(requested) {
    // An API-supplied interface occupies the caller slot just like source DSL.
    // This changes expected obligations only; implementation facts stay intact.
    context={...implementation,bindings:[...(implementation.bindings ?? []).filter((binding: any)=>binding.path!==path),
      ...implementation.cases.map((scenario: any)=>({...scenario,path,declaration:{contract,source:{start:0,end:0}}}))]};
  }
  const instances=layoutInstances(context),boundaries=directInstances(instances,path,implementation.cases);
  const local=localLayout(implementation,boundaries),localKeys=new Set(local.boxes.map(boxKey));
  const placements=parentPlacements(context,instances,path,implementation.cases);
  const external=placements.flatMap((placement: any)=>placement.cases.map((scenario: any)=>({...scenario,path})));
  const externalKeys=new Set(external.map(boxKey));
  const inputs={inline:{coefficient:'1',constant:exact(q(-(implementation.scope.hostInset ?? 0)))},block:{coefficient:'0',heightCoefficient:'1',constant:exact(q(-(implementation.scope.hostBlockInset ?? 0)))}};
  const extractedDomain=and([...interval(implementation.scope.viewport,'width'),...(implementation.scope.viewport.height ? interval(implementation.scope.viewport.height,'height') : ['false'])]);
  const domain=instance ? extractedDomain : requires(contract,inputs),base={component:contract.component,scope:implementation.scope,complete:implementation.complete,diagnostics:implementation.diagnostics,assumptions:implementation.assumptions};
  const obligations=implementation.checks.filter((row: SizeRow)=>row.code!=='E_LAYOUT_ITEM_SIZE').map((row: SizeRow)=>({...metadata(row),code:row.code,axis:row.axis,domain:region(row),failure:`(> ${affine(row.required)} ${affine(row.available)})`,available:row.available,required:row.required}));
  for(const row of implementation.errors) obligations.push({...metadata(row),code:row.code,axis:row.axis,domain:row.range ? region(row) : 'true',failure:'true'});
  for(const box of implementation.boxes) {
    if(box.boxSizing!=='border-box') obligations.push({...metadata(box),code:'E_LAYOUT_PROFILE',domain:region(box),failure:'true'});
    if(contract.profile.id===SafeGrid.id && box.position==='absolute' && localKeys.has(boxKey(box)) && !externalKeys.has(boxKey(box))) obligations.push({...metadata(box),code:'E_LAYOUT_PROFILE',domain:region(box),failure:'true'});
    if(box.position==='absolute') for(const axis of ['inline','block']) if(box.border[axis] && box.allocated[axis])
      obligations.push({...metadata(box),code:'E_LAYOUT_ABSOLUTE_ALLOCATION',axis,domain:region(box),failure:`(not (= ${affine(box.border[axis])} ${affine(box.allocated[axis])}))`});
    for(const axis of ['inline','block']) if(box.border[axis] && box.allocated[axis]) obligations.push({...metadata(box),code:'E_LAYOUT_FIT',axis,
      domain:region(box),failure:`(> ${affine(box.border[axis])} ${affine(box.allocated[axis])})`,available:box.allocated[axis],required:box.border[axis]});
  }
  const coverage=[],groups=new Map(implementation.cases.map((item: SizeRow)=>[identity(item),{boxes:[],presence:[]}]));
  for(const key of ['boxes','presence','checks','errors']) for(const row of implementation[key]) {
    const group: any=groups.get(identity(row));if(!group) throw new TypeError('Layout facts contain an undeclared case');if(key in group) group[key].push(row);
  }
  for(const [key,group] of groups) {
    const [variant,scrollbarProfile]=JSON.parse(key as any),caseMetadata={...(variant!==null ? {variant} : {}),...(scrollbarProfile!==null ? {scrollbarProfile} : {})};
    const paths=new Map();for(const box of (group as any).boxes) {if(!paths.has(box.path)) paths.set(box.path,[]);if(fullBox(box)) paths.get(box.path).push(region(box));}
    const root=(group as any).boxes.filter((box: any)=>box.path===path && fullBox(box) && box.allocated.block);
    coverage.push({...caseMetadata,code:'U_LAYOUT_COVERAGE',path,domain:'true',failure:`(not ${and([extractedDomain,or(root.map(region))])})`});
    for(const row of (group as any).presence) coverage.push({...metadata(row),code:'U_LAYOUT_COVERAGE',domain:region(row),failure:`(not ${or(paths.get(row.path) ?? [])})`});
  }
  if(contract.profile.id===PositionedGrid.id) {
    const positioned=positionedObligations(contract,local,path,{exposed:exposedRoots(boundaries),external});
    obligations.push(...positioned.obligations);coverage.push(...positioned.coverage);
  }
  // A separately requested child proof must verify the caller's placement too.
  // Recursive parent checks already contain this transfer and do not repeat it.
  if(transfer) for(const {parent} of placements) {
    validateContract(parent.contract);
    const parentScope=scopeLayout(context,parent.contract,parent.path,parent.cases);
    const parentChildren=directInstances(instances,parent.path,parent.cases);
    const parentExternal=parentPlacements(context,instances,parent.path,parent.cases).flatMap((p: any)=>p.cases.map((scenario: any)=>({...scenario,path:parent.path})));
    const positioned=positionedObligations(parent.contract,localLayout(parentScope,parentChildren),parent.path,{exposed:exposedRoots(parentChildren),external:parentExternal});
    obligations.push(...positioned.obligations);coverage.push(...positioned.coverage);
  }
  for(const binding of children) {
    if(!object(binding,['path','contract']) || typeof binding.path!=='string') throw new TypeError('Invalid child path binding');
    validateContract(binding.contract);
    const boxes=implementation.boxes.filter((box: any)=>box.path===binding.path);
    if(!boxes.length) {if(instance && binding.path===path) continue;throw new TypeError(`Child contract path does not exist: ${binding.path}`);}
    for(const box of boxes) {
      if(box.position==='absolute' && !parentPlacements(context,instances,binding.path,[box]).length) {coverage.push({...metadata(box),code:'U_LAYOUT_ABSOLUTE_ALLOCATION',domain:region(box),failure:'true'});continue;}
      if(!box.allocated.inline || !box.allocated.block) {coverage.push({...metadata(box),code:'U_LAYOUT_COVERAGE',domain:region(box),failure:'true'});continue;}
      for(const [axis,key] of [['inline','inlineSize'],['block','blockSize']]) {
        const value=box.allocated[axis],range=binding.contract.requires[key];
        for(const [failure,available,required] of [
          [`(< ${affine(value)} ${affine(scalarRange(range.minExact))})`,value,scalarRange(range.minExact)],
          [`(> ${affine(value)} ${affine(scalarRange(range.maxExact))})`,scalarRange(range.maxExact),value],
        ]) obligations.push({...metadata(box),code:'E_LAYOUT_CHILD_REQUIRES',axis,domain:region(box),failure,available,required});
      }
    }
  }
  for(const child of boundaries) {
    const scoped=scopeLayout(context,child.contract,child.path,child.cases);
    const dependency: any=conformance(child.contract,scoped,{path:child.path,instance:true,children:[{path:child.path,contract:child.contract}],context,depth:depth+1,transfer:false});
    obligations.push(...dependency.model.obligations);coverage.push(...dependency.coverage.obligations);
  }
  return snapshot({version:1,kind:'obligation',operation:'conformance',contract,implementation,children,...(instance ? {instance:{path}} : {}),
    ...(boundaries.length ? {dependencies:boundaries.map(child=>({component:child.contract.component,path:child.path}))} : {}),
    ...(placements.length ? {placementTransfers:placements.map(({parent,cases}: any)=>({caller:parent.contract.component,path:parent.path,cases,allocation:'used-border-box'}))} : {}),
    coverage:makeModel(base,domain,coverage),model:makeModel(base,domain,obligations)});
}
const scalarRange=(constant: any)=>({coefficient:'0',constant});

/** Check an actual allocation against Requires; never use Requires to prune inputs. */
export function createInstanceObligationIR(contract: ContractIR,implementation: LayoutIR,options: {path:string;cases?:readonly LayoutScenarioIdentity[]}): ObligationIR {
  if(!object(options,['path','cases'])) throw new TypeError('Invalid instance options');
  const {path,cases=implementation.cases}=options;
  validateContract(contract);
  if(typeof path!=='string' || !path) throw new TypeError('A native instance path is required');
  const scoped=scopeLayout(implementation,contract,path,cases);
  return conformance(contract,scoped,{path,instance:true,children:[{path,contract}],context:implementation});
}

/** Bind source declarations to concrete boxes after structural expansion. */
export function createDeclaredObligations(implementation: LayoutIR): readonly ObligationIR[] {
  return Object.freeze(layoutInstances(implementation).map(({path,contract,cases})=>createInstanceObligationIR(contract,implementation,{path,cases})));
}

/** Both v1 contracts guarantee Fit; replacement must accept every old input. */
export function createRefinementObligationIR(previous: ContractIR,next: ContractIR): ObligationIR {
  validateContract(previous);validateContract(next);
  if(previous.component!==next.component) throw new TypeError('Refinement component must match');
  if(previous.profile.id!==next.profile.id || JSON.stringify(previous.spaces)!==JSON.stringify(next.spaces) || JSON.stringify(previous.overlays)!==JSON.stringify(next.overlays)) throw new TypeError('Refinement requires identical profiles and positioned bindings');
  const inputs={inline:{coefficient:'1',constant:'0'},block:{coefficient:'0',heightCoefficient:'1',constant:'0'}};
  const scope={axis:'both',viewport:{...previous.requires.inlineSize,height:previous.requires.blockSize},hostInset:0,hostBlockInset:0,closedCSS:true,browserRounding:false,blockSizing:true};
  const base={component:next.component,scope,complete:true,diagnostics:[],assumptions:[]};
  return snapshot({version:1,kind:'obligation',operation:'refinement',contract:next,previous,
    model:makeModel(base,requires(previous,inputs),[{code:'E_LAYOUT_REFINEMENT',domain:'true',failure:`(not ${requires(next,inputs)})`}])});
}

export async function verifyObligationIR(obligation: ObligationIR,api: LayoutSolverAPI,options?: {timeoutMs?:number}): Promise<ContractProof> {
  if(obligation?.kind!=='obligation' || obligation.version!==1 || !['conformance','refinement'].includes(obligation.operation)) throw new TypeError('Invalid ObligationIR');
  let coverage;
  if((obligation as any).coverage) {
    coverage=await verifyLayoutModel((obligation as any).coverage,api,options);
    if(coverage.status!=='verified') return {version:1,status:'unknown',operation:obligation.operation,contract:obligation.contract,...((obligation as any).instance ? {instance:(obligation as any).instance} : {}),...((obligation as any).dependencies ? {dependencies:(obligation as any).dependencies} : {}),...((obligation as any).placementTransfers ? {placementTransfers:(obligation as any).placementTransfers} : {}),coverage,
      proof:{...coverage,status:'unknown',complete:false,diagnostics:[...coverage.diagnostics,...(coverage.status==='violated' ? [unknown('U_LAYOUT_COVERAGE','Implementation facts do not cover every required input, box and case')] : [])] as any}};
  }
  const proof=await verifyLayoutModel(obligation.model as any,api,options);
  return {version:1,status:proof.status,operation:obligation.operation,contract:obligation.contract,...((obligation as any).instance ? {instance:(obligation as any).instance} : {}),...((obligation as any).dependencies ? {dependencies:(obligation as any).dependencies} : {}),...((obligation as any).placementTransfers ? {placementTransfers:(obligation as any).placementTransfers} : {}),...(coverage ? {coverage} : {}),proof};
}
