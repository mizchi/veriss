import {copyFileSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {readComparison} from '../../packages/veriss/bin/comparison.mjs';

export function buildLayoutDiff(dir, source, header) {
  const input = join(source,'diff'), out = join(dir,'diff');
  mkdirSync(out, {recursive:true});
  const {html,before,after,report,candidates} = readComparison(join(input,'comparison.json'));
  const writeFrame = (name, css) => writeFileSync(join(out,name+'.html'), html.replace('</head>', '<style>'+css+'</style></head>'));
  writeFrame('base',before);
  const variants = {};
  for (const entry of [{name:'head',css:after,report}, ...candidates]) {
    writeFrame(entry.name, entry.css);
    const {status,changes,shots,after} = entry.report;
    variants[entry.name] = {status,changes,shots,layout:after.status};
  }
  if (report.status !== 'changed' || !report.shots.length) throw Error('The layout diff example needs a reproducible witness');
  writeFileSync(join(out,'results.json'), JSON.stringify({viewport:report.viewport, variants}));
  writeFileSync(join(out,'index.html'), readFileSync(join(input,'index.html'),'utf8').replace('<!--HEADER-->', header));
  copyFileSync(join(input,'preview.mjs'),join(out,'preview.mjs'));
}
