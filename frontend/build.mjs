import {cpSync,mkdirSync,rmSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export function buildFrontend(destination=path.join(root,'build/frontend')){
 const out=path.resolve(destination);
 if(out===root||!out.startsWith(root+path.sep)||!['build','dist'].includes(path.relative(root,out).split(path.sep)[0]))throw Error('Frontend output must be under build/ or dist/.');
 rmSync(out,{recursive:true,force:true});mkdirSync(out,{recursive:true});
 cpSync(path.join(root,'frontend/public'),out,{recursive:true});
 cpSync(path.join(root,'shared/family-dates-model.js'),path.join(out,'family-dates-model.js'));
 return out;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))console.log('Frontend built:',buildFrontend());
