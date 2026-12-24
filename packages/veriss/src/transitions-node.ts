import {createTransitionIR,createTransitionObligation,verifyTransitionObligation} from './transitions.ts';
import type {LayoutSummary} from './layout-contracts.ts';
import type {NoShiftContract,NoShiftProof} from './transitions.ts';


/** Build-only helper; Workers call the pure verifier with their own Z3 API. */
export async function verifyNoShift(before: LayoutSummary,after: LayoutSummary,contract: NoShiftContract,options?: {timeoutMs?:number}): Promise<NoShiftProof> {
  const obligation=createTransitionObligation(contract,createTransitionIR({before,after}));
  const {init,killThreads}=await import('z3-solver');
  const api=await init();
  try {return await verifyTransitionObligation(obligation,api,options);}
  finally {await killThreads(api.em);}
}
