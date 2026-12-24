import {verifyObligationIR,createLayoutIR,createDeclaredObligations} from './layout-contract.ts';
import type {ObligationIR,ContractProof} from './layout-contract.ts';


/** Build-only convenience; browser Workers supply their own Z3 API instead. */
export async function verifyContractObligation(obligation: ObligationIR,options?: {timeoutMs?:number}): Promise<ContractProof> {
  const {init,killThreads}=await import('z3-solver');
  const api=await init();
  try {return await verifyObligationIR(obligation,api,options);}
  finally {await killThreads(api.em);}
}

export async function verifyDeclaredLayouts(report: import('./layout-contracts.ts').LayoutSummary,options?: {timeoutMs?:number}): Promise<ContractProof[]> {
  const obligations=createDeclaredObligations(createLayoutIR(report));
  if(!obligations.length) return [];
  const {init,killThreads}=await import('z3-solver');
  const api=await init();
  try {
    const results=[];
    for(const obligation of obligations) results.push(await verifyObligationIR(obligation,api,options));
    return results;
  } finally {await killThreads(api.em);}
}
