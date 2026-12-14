import {createWriteStream,existsSync,renameSync,unlinkSync} from 'node:fs';
import {pipeline} from 'node:stream/promises';
import {Transform} from 'node:stream';
import {randomUUID,createHash} from 'node:crypto';
import path from 'node:path';
import {requestContext} from './collaboration.mjs';
export const inboxLimit=100*1024*1024;
const extensions=new Set(['.pdf','.jpg','.jpeg','.png','.webp','.heic','.heif','.docx','.txt']);
export function createDocumentInbox({dataDir,get,all,put,json,body,error}){
 const kind='documentInbox',base='/api/v1/document-inbox';
 const output=d=>({...d,url:'/documents/'+encodeURIComponent(d.filename),downloadUrl:'/documents/'+encodeURIComponent(d.filename)+'?download'});
 const fail=(message,status=400)=>{throw error(message,status);};
 const text=(v,key,max)=>{if(typeof v!=='string'||v.length>max)fail(key+' must be text of at most '+max+' characters.');return v.trim();};
 const ids=(v,collection)=>{if(!Array.isArray(v)||v.length>100||v.some(id=>typeof id!=='string'||!get(collection,id)))fail('Choose up to 100 existing '+collection+' records.');return [...new Set(v)];};
 const validBytes=(ext,head)=>{const s=head.toString('latin1');if(ext==='.pdf')return head.subarray(0,1024).includes(Buffer.from('%PDF-'));if(['.jpg','.jpeg'].includes(ext))return head[0]===255&&head[1]===216&&head[2]===255;if(ext==='.png')return head.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));if(ext==='.webp')return s.startsWith('RIFF')&&s.slice(8,12)==='WEBP';if(['.heic','.heif'].includes(ext))return s.slice(4,8)==='ftyp';if(ext==='.docx')return head[0]===80&&head[1]===75&&head[2]===3&&head[3]===4;return !head.includes(0);};
 async function handle(req,res,url){
  if(url.pathname!==base&&!url.pathname.startsWith(base+'/'))return false;
  const tail=url.pathname.slice(base.length),id=/^\/([\w-]+)$/.exec(tail)?.[1];
  if(req.method==='GET'){
   if(id){const d=get(kind,id);if(!d)fail('Document not found.',404);json(res,200,output(d));return true;}
   if(tail)fail('Not found.',404);
   let items=all(kind).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
   const status=url.searchParams.get('status'),q=(url.searchParams.get('q')||'').toLowerCase();if(status)items=items.filter(d=>d.status===status);if(q)items=items.filter(d=>[d.title,d.originalName,d.description,d.summary,d.transcription].join(' ').toLowerCase().includes(q));
   const limit=Number(url.searchParams.get('limit')||50),offset=Number(url.searchParams.get('offset')||0);if(!Number.isSafeInteger(limit)||limit<1||limit>500||!Number.isSafeInteger(offset)||offset<0)fail('Use limit 1–500 and an offset of 0 or more.');
   json(res,200,{items:items.slice(offset,offset+limit).map(output),total:items.length,limit,offset});return true;
  }
  if(req.method==='POST'&&!tail){
   const originalName=text(url.searchParams.get('name')||'','name',250),ext=path.extname(originalName).toLowerCase();if(!extensions.has(ext))fail('Choose a PDF, JPG, PNG, WebP, HEIC, Word (.docx), or text file.');
   const personIds=ids((url.searchParams.get('personIds')||'').split(',').filter(Boolean),'people');
   const title=text(url.searchParams.get('title')||originalName,'title',300),description=text(url.searchParams.get('description')||'','description',5000);if(!title)fail('Give the document a title.');
   if(Number(req.headers['content-length'])>inboxLimit)fail('Each document must be under 100 MB.',413);
   const id=randomUUID(),filename='inbox-'+id+ext,target=path.join(dataDir,'documents',filename),temp=target+'.part';let size=0,head=Buffer.alloc(0);const digest=createHash('sha256');
   try{await pipeline(req,new Transform({transform(chunk,encoding,cb){size+=chunk.length;if(head.length<4096)head=Buffer.concat([head,chunk.subarray(0,4096-head.length)]);digest.update(chunk);cb(size>inboxLimit?error('Each document must be under 100 MB.',413):null,chunk);}}),createWriteStream(temp,{flags:'wx'}));if(!size)fail('The document is empty.');if(!validBytes(ext,head))fail('The contents do not match the selected document type.');renameSync(temp,target);
    const actor=requestContext.getStore()?.actor,d={id,filename,originalName,title,description,personIds,size,sha256:digest.digest('hex'),status:'pending',summary:'',transcription:'',processingNotes:'',error:'',sourceIds:[],mediaIds:[],uploadedBy:{name:actor?.name||'Archive contributor',type:actor?.type||'unknown',...(actor?.personId?{personId:actor.personId}:{})},version:1,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()};put(kind,d);res.setHeader('Location',base+'/'+id);json(res,201,output(d));return true;
   }catch(e){if(existsSync(temp))unlinkSync(temp);if(existsSync(target))unlinkSync(target);throw e;}
  }
  if(req.method==='PATCH'&&id){
   const d=get(kind,id);if(!d)fail('Document not found.',404);const input=await body(req),allowed=['version','title','description','personIds','status','summary','transcription','processingNotes','error','sourceIds','mediaIds'];for(const key of Object.keys(input))if(!allowed.includes(key))fail('Unknown or immutable field: '+key);
   let hv;const raw=req.headers['if-match'];if(raw!==undefined){if(!/^"?[1-9]\d*"?$/.test(raw)||raw.startsWith('"')!==raw.endsWith('"'))fail('If-Match must contain a numeric version.');hv=Number(raw.replaceAll('"',''));}
   if(hv!==undefined&&input.version!==undefined&&hv!==input.version)fail('If-Match and JSON version must agree.');const version=hv??input.version;if(version===undefined)fail('Supply the current version.',428);if(!Number.isSafeInteger(version)||version<1)fail('version must be a positive integer.');if(d.version!==version)fail('This document changed. Read its current version and reconcile.',409);
   const processor=['status','summary','transcription','processingNotes','error','sourceIds','mediaIds'];if(processor.some(k=>Object.hasOwn(input,k))&&requestContext.getStore()?.actor?.type!=='automation')fail('Processing results are updated by the archive research assistant.',403);
   const next={...d};for(const [k,max]of Object.entries({title:300,description:5000,summary:10000,transcription:300000,processingNotes:50000,error:5000}))if(Object.hasOwn(input,k))next[k]=text(input[k],k,max);if(!next.title)fail('Give the document a title.');for(const [k,collection]of Object.entries({personIds:'people',sourceIds:'sources',mediaIds:'media'}))if(Object.hasOwn(input,k))next[k]=ids(input[k],collection);
   if(Object.hasOwn(input,'status')){if(!['pending','processing','processed','needs-review','failed'].includes(input.status))fail('Choose a supported processing status.');next.status=input.status;if(next.status==='processing')next.processingStartedAt=new Date().toISOString();if(['processed','needs-review','failed'].includes(next.status)){next.processedAt=new Date().toISOString();next.processedBy=requestContext.getStore().actor.name;}}
   if(next.status==='processed'&&!next.summary)fail('A processed document needs a readable findings summary.');if(next.status==='needs-review'&&!next.processingNotes)fail('Explain what needs review.');if(next.status==='failed'&&!next.error)fail('Explain why processing failed.');
   next.version++;next.updatedAt=new Date().toISOString();put(kind,next);json(res,200,output(next));return true;
  }
  fail('Document inbox endpoint not found.',404);
 }
 return {handle};
}
