import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,mkdir,readdir,rename,symlink,rm} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {packVeriss} from './support/pack-veriss.mjs';

const packageRoot=fileURLToPath(new URL('../packages/veriss/',import.meta.url));

test('CSS verifier implementation and types have no imports outside their package source', async () => {
  const root=join(packageRoot,'src');
  for(const entry of await readdir(root,{recursive:true})) {
    if(!/\.(?:mjs|mts|ts)$/.test(entry)) continue;
    const file=join(root,entry),source=await readFile(file,'utf8');
    assert.doesNotMatch(source,/ProgramIR|\.isle\b|from ['"].*(?:playwright|compiler)/,entry);
    for(const match of source.matchAll(/(?:from\s*|import\s*\()\s*['"](\.[^'"]+)['"]/g)) {
      assert.ok(resolve(dirname(file),match[1]).startsWith(root+'/'),`${entry} imports outside the core: ${match[1]}`);
    }
  }
});

test('an isolated npm consumer verifies HTML and runs Z3 without installing Isle', async () => {
  const directory=await mkdtemp(join(tmpdir(),'veriss-consumer-'));
  try {
    const packed=await packVeriss(directory);
    assert.equal(packed.status,0,packed.stderr || packed.stdout);
    const archive=(await readdir(directory)).find(file=>file.endsWith('.tgz'));
    const unpacked=spawnSync('tar',['-xzf',join(directory,archive),'-C',directory],{encoding:'utf8'});
    assert.equal(unpacked.status,0,unpacked.stderr);
    const app=join(directory,'app');
    await mkdir(join(app,'node_modules/@mizchi'),{recursive:true});
    await rename(join(directory,'package'),join(app,'node_modules/veriss'));
    const metadata=JSON.parse(await readFile(join(app,'node_modules/veriss/package.json'),'utf8'));
    // The build ships, not the workspace's stubs nor the TypeScript sources, which Node refuses under node_modules.
    const shipped=await readdir(join(app,'node_modules/veriss'),{recursive:true});
    assert.deepEqual(shipped.filter(file=>/^src\//.test(file) || /(?<!\.d)\.ts$/.test(file)),[]);
    for(const file of shipped.filter(file=>/^dist\/.*\.m?[jt]s$/.test(file))) assert.doesNotMatch(await readFile(join(app,'node_modules/veriss',file),'utf8'),/from\s*['"][^'"]*(?:\/src\/|(?<!\.d)\.ts['"])/,file);
    // Every source module has its built one, under the .mjs name `veriss/src/*` has always had.
    for(const file of await readdir(join(packageRoot,'src'),{recursive:true})) {
      if(/\.(?:mjs|ts)$/.test(file)) assert.ok(shipped.includes(join('dist',file.replace(/(?<!\.d)\.ts$/,'.mjs'))),file);
    }
    for(const entry of Object.values(metadata.exports)) {
      if(typeof entry==='string') continue; // a deep-import pattern (./src/*), not an entry point
      assert.ok((await readFile(join(app,'node_modules/veriss',entry.types),'utf8')).length);
    }
    for(const name of Object.keys(metadata.dependencies)) {
      await symlink(join(packageRoot,'node_modules',name),join(app,'node_modules',name),'dir');
    }
    await writeFile(join(app,'package.json'),'{"type":"module"}');
    await writeFile(join(app,'check.mjs'),`import assert from 'node:assert/strict';
import {analyzeHTML} from 'veriss/html';
import {verifyLayoutReport} from 'veriss/z3/node';
import {createContractIR,createLayoutIR,createObligationIR} from 'veriss/contracts';
import {verifyContractObligation} from 'veriss/contracts/node';
import {createMotionTrack} from 'veriss/motion';
import {createNoShiftContract} from 'veriss/transitions';
import {verifyNoShift} from 'veriss/transitions/node';
import {analyzeLayout} from 'veriss';
import {q,exact} from 'veriss/src/layout/linear.mjs';
assert.equal(exact(q('0.5')),'1/2');
const report=analyzeHTML('<main class="row"><div></div><div></div></main>',{
  name:'Document',css:'*{box-sizing:border-box}.row{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));height:100px;grid-template-rows:100px}',viewport:{min:160,max:400,height:{min:100,max:100}}
});
assert.equal(report.status,'verified');
assert.equal(createMotionTrack(0,[{duration:2,to:1}]).sample(1).value,0.5);
assert.equal((await verifyLayoutReport(report)).status,'verified');
const contract=createContractIR({component:'Document',requires:{inlineSize:{min:160,max:400},blockSize:{min:100,max:100}}});
assert.equal((await verifyContractObligation(createObligationIR(contract,createLayoutIR(report)))).status,'verified');
const stable=createNoShiftContract({name:'Stable',targets:[{name:'root',before:'Document',after:'Document'}]});
assert.equal((await verifyNoShift(report,report,stable)).status,'verified');
const named=analyzeLayout({tag:'main',classes:['row'],children:[{tag:'div',targets:['action']},{tag:'div'}]},{name:'Document',css:'*{box-sizing:border-box}.row{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));height:100px;grid-template-rows:100px}',viewport:{min:160,max:400,height:{min:100,max:100}}});
const target=createNoShiftContract({name:'Named',targets:[{name:'action',before:{id:'action',within:'Document'},after:{id:'action',within:'Document'}}]});
assert.equal((await verifyNoShift(named,named,target)).status,'verified');
await assert.rejects(import('@isle/prototype/compiler'),{code:'ERR_MODULE_NOT_FOUND'});
`);
    const checked=spawnSync(process.execPath,['check.mjs'],{cwd:app,encoding:'utf8',env:{...process.env,PATH:'/usr/bin:/bin'},timeout:30000});
    assert.equal(checked.status,0,checked.stderr || checked.stdout);
  } finally {await rm(directory,{recursive:true,force:true});}
});
