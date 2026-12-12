import {createRequire} from 'node:module';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const require=createRequire(resolve(root,'apps/desktop/package.json'));
const {compile}=require('json-schema-to-typescript');
const result=spawnSync('cargo',['run','--quiet','--locked','-p','brain-core','--example','export_schema'],{cwd:root,encoding:'utf8'});
if(result.status!==0)throw new Error(result.stderr);
const schema=JSON.parse(result.stdout);
// json-schema-to-typescript consumes definitions rather than draft 2020-12 $defs.
const converted=JSON.parse(JSON.stringify(schema).replaceAll('"$defs"','"definitions"').replaceAll('#/$defs/','#/definitions/'));
const ts=await compile(converted,'Contracts',{bannerComment:'/* Generated from brain-core; run npm run contracts. Do not edit. */',additionalProperties:false});
if(process.argv.includes('--check')){
  if(await readFile(resolve(root,'packages/contracts/schema.json'),'utf8')!==result.stdout||await readFile(resolve(root,'packages/contracts/src/generated.ts'),'utf8')!==ts)throw new Error('Contract drift: run npm run contracts');
}else{
  await writeFile(resolve(root,'packages/contracts/schema.json'),result.stdout);
  await writeFile(resolve(root,'packages/contracts/src/generated.ts'),ts);
}
