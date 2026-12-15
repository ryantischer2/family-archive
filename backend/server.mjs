import http from 'node:http';
import {openRecordStore} from './store.mjs';
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync, copyFileSync } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { handleApiV1 } from './api-v1.mjs';
import { openapi } from './openapi.mjs';
import {createDocumentInbox} from './document-inbox.mjs';
import {createResearchQueue} from './research-queue.mjs';
import {createCollaboration,requestContext} from './collaboration.mjs';
import {normalizeSocialLinks,normalizeProfession,marriageFields} from './profile-fields.mjs';

const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const frontendRoot=path.join(root,'frontend','public');
const apiOnly=process.env.API_ONLY==='true';
const dataDir=process.env.DATA_DIR || path.join(root,'data');
const configPath=path.join(dataDir,'archive-config.json');
const archiveConfig=()=>({...(existsSync(configPath)?{title:'Family Archive',brand:'FAMILY',description:'Our shared family history.',homePersonIds:[],homeLabel:'Our family',branchPersonId:'',branchLabel:'Another branch',researchQuestions:[],featuredBranches:[],defaultDepth:2,...JSON.parse(readFileSync(configPath,'utf8'))}:JSON.parse(readFileSync(path.join(root,'examples','lincoln','config.json'),'utf8'))),demo:false});
for(const d of [dataDir,path.join(dataDir,'media'),path.join(dataDir,'documents'),path.join(dataDir,'backups')]) mkdirSync(d,{recursive:true});
let collaboration;
const {db,get,all,put,transaction}=openRecordStore(path.join(dataDir,'archive.sqlite'),(kind,item,old)=>collaboration?.record(kind,item,old));
if(!get('meta','initialized')) {
 const seedPath=process.env.SEED_FILE|| (existsSync(path.join(dataDir,'seed.json'))?path.join(dataDir,'seed.json'):path.join(root,'examples','lincoln','seed.json'));
 const seed=JSON.parse(readFileSync(seedPath,'utf8'));
 for(const media of seed.media||[]){const original=path.join(path.dirname(seedPath),'media',media.filename);if(existsSync(original))copyFileSync(original,path.join(dataDir,'media',media.filename));}
 db.exec('BEGIN');
 try {for(const kind of ['people','relationships','sources','media','documents','journeys','military'])for(const item of seed[kind]||[])put(kind,item);put('meta',{id:'initialized',at:new Date().toISOString()});db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}
}
function backup(){const file=path.join(dataDir,'backups',`archive-${new Date().toISOString().slice(0,10)}.sqlite`);if(!existsSync(file))db.exec(`VACUUM INTO '${file.replaceAll("'","''")}'`);}
backup(); const timer=setInterval(backup,3600000);timer.unref();
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'application/javascript; charset=utf-8','.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.webp':'image/webp','.gif':'image/gif','.avif':'image/avif','.heic':'image/heic','.heif':'image/heif','.mp4':'video/mp4','.m4v':'video/mp4','.webm':'video/webm','.mov':'video/quicktime','.pdf':'application/pdf','.json':'application/json; charset=utf-8','.svg':'image/svg+xml','.txt':'text/plain; charset=utf-8','.docx':'application/vnd.openxmlformats-officedocument.wordprocessingml.document'};
const uploadExt=new Set(['.jpg','.jpeg','.png','.webp','.gif','.avif','.heic','.heif','.mp4','.m4v','.webm','.mov','.pdf']);
const error=(message,status=400)=>Object.assign(new Error(message),{status});
function json(res,status,obj){const version=Number.isInteger(obj?.version)?obj.version:obj?.person?.version;if(Number.isInteger(version)&&!res.hasHeader('ETag'))res.setHeader('ETag',`"${version}"`);const id=obj?.id||obj?.person?.id;if(status===201&&res.apiCollectionLocation&&id)res.setHeader('Location',res.apiCollectionLocation+'/'+encodeURIComponent(id));res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(obj));}
async function body(req){if(req.apiInput){const input=req.apiInput;delete req.apiInput;return input;}const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>1024*1024)throw error('This record is too large.',413);chunks.push(chunk);}let input;try{input=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw error('Please send a valid record.');}if(!input||typeof input!=='object'||Array.isArray(input))throw error('Send a JSON object.');return input;}
const text=(value,max=20000)=>String(value??'').trim().slice(0,max);
function person(input,old){if(!text(input.name,180))throw error('Please enter a name.');return {...old,id:old?.id||randomUUID(),name:text(input.name,180),birth:text(input.birth,200),death:text(input.death,200),place:text(input.place,300),status:['Record-supported','Family testimony','Compiled genealogy','Needs research'].includes(input.status)?input.status:'Family testimony',bio:text(input.bio,50000),notes:text(input.notes,30000),role:text(input.role,300),profession:normalizeProfession(input.profession===undefined?(old?.profession||''):input.profession),socialLinks:normalizeSocialLinks(input.socialLinks===undefined?(old?.socialLinks||[]):input.socialLinks),sourceIds:old?.sourceIds||[],coverMediaId:old?.coverMediaId||'',version:(old?.version||0)+1,updatedAt:new Date().toISOString()};}
export function validateRelationship(rel,people,relations){
 marriageFields(rel);
 if(!['parent','partner','sibling','step-parent','grandparent','relative'].includes(rel.type))throw error('Choose a supported family relationship.');
 if(rel.fromId===rel.toId)throw error('A person cannot be related to themselves.');
 if(!people.some(p=>p.id===rel.fromId)||!people.some(p=>p.id===rel.toId))throw error('Both people must exist.');
 if(relations.some(r=>r.type===rel.type&&((r.fromId===rel.fromId&&r.toId===rel.toId)||(['partner','sibling','relative'].includes(rel.type)&&r.toId===rel.fromId&&r.fromId===rel.toId))))throw error('These people are already connected.');
 if(['parent','grandparent'].includes(rel.type)) {const seen=new Set();const visit=id=>{if(id===rel.fromId)return true;if(seen.has(id))return false;seen.add(id);return relations.filter(r=>['parent','grandparent'].includes(r.type)&&r.fromId===id).some(r=>visit(r.toId));};if(visit(rel.toId))throw error('That relationship would create a loop in the family tree.');}
}
function relationship(input){return {id:randomUUID(),type:input.type,...marriageFields(input),fromId:input.fromId,toId:input.toId,status:text(input.status||'Family testimony',120),note:text(input.note,2000),version:1,updatedAt:new Date().toISOString()};}
function updatePerson(input,id){const old=get('people',id);if(!old)throw error('Person not found.',404);if(input.version!==old.version)throw error('This profile changed in another window. Reload it before saving.',409);const p=person({...old,...input},old);if(input.coverMediaId!==undefined){if(input.coverMediaId==='')p.coverMediaId='';else{const cover=get('media',input.coverMediaId);if(!cover||cover.kind!=='photo'||!cover.personIds.includes(old.id))throw error('Choose a photo attached to this person.');p.coverMediaId=cover.id;}}put('people',p);return p;}
function file(req,res,filePath,downloadName){
 if(!existsSync(filePath)||!statSync(filePath).isFile())throw error('File not found.',404);
 const ext=path.extname(filePath).toLowerCase();
 const size=statSync(filePath).size,headers={'Content-Type':mime[ext]||'application/octet-stream','Accept-Ranges':'bytes','Cache-Control':['.html','.css','.js'].includes(ext)?'no-cache':'private, max-age=300'};
 if(downloadName)headers['Content-Disposition']=`attachment; filename="${downloadName.replace(/[^a-zA-Z0-9._ -]/g,'_')}"`;
 let start=0,end=size-1,status=200;
 if(req.headers.range){const m=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range);if(!m||(!m[1]&&!m[2])){res.writeHead(416,{'Content-Range':`bytes */${size}`});return res.end();}if(!m[1])start=Math.max(0,size-Number(m[2]));else{start=Number(m[1]);if(m[2])end=Math.min(end,Number(m[2]));}if(start>end||start>=size){res.writeHead(416,{'Content-Range':`bytes */${size}`});return res.end();}status=206;headers['Content-Range']=`bytes ${start}-${end}/${size}`;}
 headers['Content-Length']=Math.max(0,end-start+1);res.writeHead(status,headers);if(req.method==='HEAD')return res.end();createReadStream(filePath,{start,end}).pipe(res);
}
collaboration=createCollaboration({db,dataDir,get,all,json,body,error});
const documentInbox=createDocumentInbox({dataDir,get,all,put,json,body,error});
const researchQueue=createResearchQueue({get,all,put,transaction,json,body,error});
export const server=http.createServer((req,res)=>requestContext.run({actor:null,request:req},async()=>{
 res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','same-origin');res.setHeader('X-Frame-Options','SAMEORIGIN');
 res.setHeader('Link','</api/openapi.json>; rel="service-desc"; type="application/vnd.oai.openapi+json", </api/docs>; rel="service-doc"');
 res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' blob: data: https://tile.openstreetmap.org; media-src 'self' blob:; style-src 'self'; script-src 'self'; connect-src 'self'; frame-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'");
 try {
  const url=new URL(req.url,'http://localhost');
  if(!['GET','HEAD'].includes(req.method)) {const origin=req.headers.origin;if(origin&&new URL(origin).host!==req.headers.host)throw error('Open the archive directly to make changes.',403);if(req.headers['sec-fetch-site']==='cross-site')throw error('Open the archive directly to make changes.',403);}
  if(await collaboration.handle(req,res,url))return;
  if(!['GET','HEAD'].includes(req.method))collaboration.authorize(req);
  if(await documentInbox.handle(req,res,url))return;
  if(await researchQueue.handle(req,res,url))return;
  if(url.pathname==='/archive-config.json'&&req.method==='GET')return json(res,200,archiveConfig());
  if(url.pathname==='/api/openapi.json'&&req.method==='GET')return json(res,200,openapi);
  if(!apiOnly&&(url.pathname==='/api/docs'||url.pathname==='/api/docs/')&&req.method==='GET')return file(req,res,path.join(frontendRoot,'api-docs.html'));
  if(url.pathname==='/api'&&req.method==='GET')url.pathname='/api/v1';
  if(url.pathname==='/api/v1'||url.pathname.startsWith('/api/v1/')){
   const handled=await handleApiV1(req,res,url,{get,all,put,json,body,error,updatePerson,transaction,validateRelationship,library:()=>JSON.parse(readFileSync(path.join(root,'library.json'),'utf8'))});
   if(handled)return;
  }
  if(url.pathname==='/api/health')return json(res,200,{ok:true,people:all('people').length});
  if(url.pathname==='/api/state'&&req.method==='GET')return json(res,200,{people:all('people'),relationships:all('relationships'),sources:all('sources'),media:all('media'),documents:all('documents'),journeys:all('journeys'),military:all('military'),documentInbox:all('documentInbox'),researchLeads:all('researchLeads'),researchRuns:all('researchRuns')});
  if(url.pathname==='/api/library'&&req.method==='GET')return json(res,200,JSON.parse(readFileSync(path.join(root,'library.json'),'utf8')));
  if(url.pathname==='/api/export'&&req.method==='GET'){res.setHeader('Content-Disposition','attachment; filename="family-archive-export.json"');return json(res,200,{exportedAt:new Date().toISOString(),people:all('people'),relationships:all('relationships'),sources:all('sources'),media:all('media'),documents:all('documents'),journeys:all('journeys'),military:all('military'),documentInbox:all('documentInbox'),researchLeads:all('researchLeads'),researchRuns:all('researchRuns')});}
  if(url.pathname==='/api/people'&&req.method==='POST'){
   const input=await body(req),p=person(input);let rel;
   if(input.relation){const r=input.relation;rel=relationship({...r,fromId:r.direction==='toNew'?r.existingId:p.id,toId:r.direction==='toNew'?p.id:r.existingId});validateRelationship(rel,[...all('people'),p],all('relationships'));}
   db.exec('BEGIN');try{put('people',p);if(rel)put('relationships',rel);db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}return json(res,201,{person:p,relationship:rel});
  }
  const matchPerson=/^\/api\/people\/([\w-]+)$/.exec(url.pathname);
  if(matchPerson&&req.method==='PATCH')return json(res,200,updatePerson(await body(req),matchPerson[1]));
  if(url.pathname==='/api/relationships'&&req.method==='POST'){const rel=relationship(await body(req));validateRelationship(rel,all('people'),all('relationships'));put('relationships',rel);return json(res,201,rel);}
  if(url.pathname==='/api/sources'&&req.method==='POST'){const input=await body(req);if(!get('people',input.personId))throw error('Choose a person.');if(!text(input.title,300))throw error('Give the source a title.');const source={id:randomUUID(),title:text(input.title,300),url:text(input.url,2000),type:text(input.type||'Family contribution',300),notes:text(input.notes,5000),version:1,updatedAt:new Date().toISOString()};if(source.url&&!/^https?:\/\//i.test(source.url))throw error('Use an http or https source link.');const p=get('people',input.personId);p.sourceIds=[...p.sourceIds,source.id];p.version++;p.updatedAt=new Date().toISOString();transaction(()=>{put('sources',source);put('people',p);});return json(res,201,source);}
  if(url.pathname==='/api/media'&&req.method==='POST'){
   const personId=url.searchParams.get('personId');if(!get('people',personId))throw error('Choose a person.');
   const originalName=text(url.searchParams.get('name'),250),ext=path.extname(originalName).toLowerCase();if(!uploadExt.has(ext))throw error('Choose a photo, video, or PDF. Supported: JPG, PNG, WebP, GIF, AVIF, HEIC, MP4, MOV, WebM, PDF.');
   const limit=512*1024*1024;if(Number(req.headers['content-length'])>limit)throw error('Choose a file under 512 MB.',413);
   const id=randomUUID(),filename=id+ext,temp=path.join(dataDir,'media',filename+'.part');let size=0;
   try{await pipeline(req,new Transform({transform(chunk,encoding,cb){size+=chunk.length;cb(size>limit?error('Choose a file under 512 MB.',413):null,chunk);}}),createWriteStream(temp,{flags:'wx'}));if(!size)throw error('The file was empty.');renameSync(temp,path.join(dataDir,'media',filename));}catch(e){if(existsSync(temp))unlinkSync(temp);throw e;}
   const item={id,filename,originalName,title:text(url.searchParams.get('title')||originalName,300),caption:text(url.searchParams.get('caption'),5000),date:text(url.searchParams.get('date'),100),personIds:[personId],kind:ext==='.pdf'?'document':mime[ext].startsWith('video/')?'video':'photo',size,version:1,createdAt:new Date().toISOString()};put('media',item);return json(res,201,item);
  }
  const mediaMatch=/^\/media\/([\w.-]+)$/.exec(url.pathname);if(mediaMatch&&['GET','HEAD'].includes(req.method))return file(req,res,path.join(dataDir,'media',mediaMatch[1]),url.searchParams.has('download')?mediaMatch[1]:null);
  const documentMatch=/^\/documents\/([\w.-]+)$/.exec(url.pathname);if(documentMatch&&['GET','HEAD'].includes(req.method))return file(req,res,path.join(dataDir,'documents',documentMatch[1]),url.searchParams.has('download')||/\.docx$/i.test(documentMatch[1])?documentMatch[1]:null);
  if(url.pathname.startsWith('/api/'))throw error('Not found.',404);
  if(!['GET','HEAD'].includes(req.method))throw error('Method not allowed.',405);
  if(apiOnly)throw error('This service provides the API and original files. Open the frontend to browse the archive.',404);
  if(url.pathname==='/family-dates-model.js')return file(req,res,path.join(root,'shared','family-dates-model.js'));
  let publicPath=decodeURIComponent(url.pathname);if(publicPath==='/')publicPath='/index.html';const target=path.resolve(frontendRoot,'.'+publicPath);if(!target.startsWith(frontendRoot+path.sep))throw error('Not found.',404);return file(req,res,target);
 }catch(e){if(res.headersSent){res.destroy();return;}json(res,e.status||500,{error:e.status?e.message:'Something went wrong. Please try again.'});if(!e.status)console.error(e.message);}
}));
server.requestTimeout=20*60*1000;server.headersTimeout=30000;
if(process.env.NODE_ENV!=='test')server.listen(Number(process.env.PORT||4080),process.env.HOST||'127.0.0.1',()=>console.log(`Family Archive listening on port ${process.env.PORT||4080}`));
process.on('SIGTERM',()=>server.close(()=>{db.close();process.exit(0);}));
