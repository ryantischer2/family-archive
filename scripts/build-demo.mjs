import{buildFrontend}from'../frontend/build.mjs';
import{cpSync,existsSync,mkdirSync,readFileSync,rmSync,writeFileSync}from'node:fs';
import path from'node:path';import{fileURLToPath}from'node:url';import{openapi}from'../backend/openapi.mjs';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url))),out=path.join(root,'dist');
const data=JSON.parse(readFileSync(path.join(root,'examples/lincoln/seed.json'))),config=JSON.parse(readFileSync(path.join(root,'examples/lincoln/config.json')));
// Build only the bundled historical example. Never export a running archive or data/.
rmSync(out,{recursive:true,force:true});buildFrontend(out);
mkdirSync(path.join(out,'demo'),{recursive:true});mkdirSync(path.join(out,'media'),{recursive:true});mkdirSync(path.join(out,'api/docs'),{recursive:true});
const audit=[{sequence:1,at:'2026-12-13T00:00:00Z',action:'started',kind:'archive',entityId:'example',label:'Lincoln historical example published',actor:{name:'Example publisher',type:'system'},changes:[]}];
writeFileSync(path.join(out,'demo/state.json'),JSON.stringify({...data,audit},null,2));writeFileSync(path.join(out,'archive-config.json'),JSON.stringify({...config,demo:true},null,2));
writeFileSync(path.join(out,'api/openapi.json'),JSON.stringify(openapi,null,2));
let docs=readFileSync(path.join(root,'frontend/public/api-docs.html'),'utf8').replaceAll('href="/"','href="../../"').replaceAll('href="/api-docs.css','href="../../api-docs.css').replaceAll('src="/api-docs.js','src="../../api-docs.js');
docs=docs.replace('<main>','<main><p class="intro"><strong>Read-only static example.</strong> The complete HTTP API runs on your self-hosted server. This page demonstrates its schema and emulates a people search in your browser.</p>').replace('API discovery</a>','Demo data snapshot</a>').replace('<a href="/api/v1/health">Service health</a>','');
docs=docs.replaceAll('href="/api/openapi.json"','href="../openapi.json"').replaceAll('href="/api/v1"','href="../../demo/state.json"').replaceAll('href="/api/v1/health"','href="../../demo/state.json"');
writeFileSync(path.join(out,'api/docs/index.html'),docs);writeFileSync(path.join(out,'.nojekyll'),'');
for(const m of data.media||[]){const source=path.join(root,'examples/lincoln/media',m.filename);if(!existsSync(source))throw Error('Missing historical media: '+m.filename);cpSync(source,path.join(out,'media',m.filename));}
console.log('Built historical, read-only Pages example:',out);
