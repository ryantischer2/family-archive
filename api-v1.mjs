import {randomUUID} from 'node:crypto';
import {normalizeSocialLinks} from './profile-fields.mjs';
import {buildFamilyDates} from './public/family-dates-model.js';
// Versioned, script-friendly routes. Legacy routes remain available to the website.
export async function handleApiV1(req,res,url,ctx){
 const {get,all,put,json,body,error,updatePerson,transaction,validateRelationship}=ctx;
 const base='/api/v1',route=url.pathname.slice(base.length)||'/',method=req.method;
 const fail=(message,status=400)=>{throw error(message,status);};
 const plain=input=>{if(!input||typeof input!=='object'||Array.isArray(input))fail('Send a JSON object.');return input;};
 const fields=(input,allowed)=>{plain(input);for(const key of Object.keys(input))if(!allowed.includes(key))fail(`Unknown or read-only field: ${key}.`);};
 const str=(value,name,max)=>{if(typeof value!=='string'||value.length>max)fail(`${name} must be a string of at most ${max} characters.`);return value.trim();};
 const versioned=item=>item?{...item,version:item.version||1}:null;
 const required=(kind,id)=>versioned(get(kind,id))||fail(`${kind} record not found.`,404);
 const send=(item,status=200)=>{if(Number.isInteger(item?.version))res.setHeader('ETag',`"${item.version}"`);json(res,status,item);return true;};
 const has=(input,key)=>Object.hasOwn(input,key);
 const checkVersion=(input,old)=>{
  const header=req.headers['if-match'];let headerVersion;
  if(header!==undefined){if(!/^"?[1-9]\d*"?$/.test(header)||header.startsWith('"')!==header.endsWith('"'))fail('If-Match must contain the numeric version, such as "1".');headerVersion=Number(header.replaceAll('"',''));}
  const value=headerVersion??input.version;
  if(value===undefined)fail('Supply the current version in JSON or an If-Match header.',428);
  if(!Number.isSafeInteger(value)||value<1)fail('version must be a positive integer.');
  if(headerVersion!==undefined&&input.version!==undefined&&headerVersion!==input.version)fail('If-Match and JSON version must agree.');
  if(value!==old.version)fail('This record changed. Read the current record and retry with its version.',409);
  return value;
 };
 const list=(items,searchable=[],mapItem=item=>item)=>{
  const q=(url.searchParams.get('q')||'').toLocaleLowerCase();
  if(q)items=items.filter(item=>searchable.some(key=>String(item[key]||'').toLocaleLowerCase().includes(q)));
  const integer=(key,fallback,min,max)=>{const value=url.searchParams.get(key);if(value===null)return fallback;if(!/^\d+$/.test(value)||!Number.isSafeInteger(Number(value))||Number(value)<min||Number(value)>max)fail(`${key} must be an integer from ${min} to ${max}.`);return Number(value);};
  const limit=integer('limit',50,1,500),offset=integer('offset',0,0,Number.MAX_SAFE_INTEGER);
  return send({items:items.slice(offset,offset+limit).map(mapItem),total:items.length,limit,offset});
 };
 const personFields=['name','birth','death','place','status','bio','notes','role','profession','socialLinks','coverMediaId','version'];
 const validatePerson=(input,creating=false)=>{
  fields(input,creating?[...personFields.filter(f=>f!=='version'&&f!=='coverMediaId'),'relation']:personFields);
  const lengths={name:180,birth:200,death:200,place:300,status:100,bio:50000,notes:30000,role:300,profession:300,coverMediaId:200};
  for(const key of Object.keys(lengths))if(has(input,key))str(input[key],key,lengths[key]);
  if(has(input,'socialLinks'))normalizeSocialLinks(input.socialLinks);
  if((creating||has(input,'name'))&&!input.name?.trim())fail('name cannot be empty.');
  if(has(input,'status')&&!['Record-supported','Family testimony','Compiled genealogy','Needs research'].includes(input.status))fail('Choose a supported evidence status.');
  if(input.relation){fields(input.relation,['type','existingId','direction','status','note','marriageDate','marriageNote']);if(!['toNew','fromNew'].includes(input.relation.direction))fail('relation.direction must be toNew or fromNew.');if(!get('people',input.relation.existingId))fail('relation.existingId must identify an existing person.');}
 };
 const mediaItem=item=>({...versioned(item),url:`/media/${encodeURIComponent(item.filename)}`,downloadUrl:`/media/${encodeURIComponent(item.filename)}?download`});
 if(route==='/dates'&&method==='GET')return send({...buildFamilyDates({people:all('people'),relationships:all('relationships')}),asOf:new Date().toISOString()});
 if(route==='/'&&method==='GET')return send({name:'Family Archive API',version:'1.0.0',basePath:base,docs:'/api/docs',openapi:'/api/openapi.json',resources:['people','relationships','sources','media','documents','journeys','military','library','audit','dates','document-inbox'],writePolicy:'Public reads; writes require a family-code session or private API token and are audited. PATCH requires the current version. POST creates new records and is not automatically retried.'});
 if(route==='/health'&&method==='GET')return send({ok:true,version:'1.0.0',counts:Object.fromEntries(['people','relationships','sources','media','documents','journeys','military','documentInbox'].map(kind=>[kind,all(kind).length]))});
 if(route==='/people'&&method==='GET'){
  let items=all('people').map(versioned).sort((a,b)=>a.name.localeCompare(b.name));
  if(url.searchParams.has('status'))items=items.filter(p=>p.status===url.searchParams.get('status'));
  const name=url.searchParams.get('name');if(name)items=items.filter(p=>p.name.toLocaleLowerCase().includes(name.toLocaleLowerCase()));
  const q=(url.searchParams.get('q')||'').toLocaleLowerCase();if(q)items.sort((a,b)=>Number(b.name.toLocaleLowerCase().includes(q))-Number(a.name.toLocaleLowerCase().includes(q)));
  const fields=url.searchParams.get('fields')||'summary';if(!['summary','full'].includes(fields))fail('fields must be summary or full.');
  const summary=p=>Object.fromEntries(['id','name','birth','death','place','role','profession','status','version','sourceIds','updatedAt'].filter(key=>has(p,key)).map(key=>[key,p[key]]));
  return list(items,['name','bio','notes','place','role','profession','familyGroup'],fields==='full'?item=>item:summary);
 }
 const personRoute=/^\/people\/([\w-]+)(?:\/(family|tree|sources|media))?$/.exec(route);
 if(personRoute&&method==='GET'){
  const p=required('people',personRoute[1]),section=personRoute[2];
  if(!section)return send(p);
  if(section==='sources')return list(p.sourceIds.map(id=>get('sources',id)).filter(Boolean).map(versioned),['title','notes','type','locator']);
  if(section==='media')return list(all('media').filter(m=>m.personIds.includes(p.id)).map(mediaItem),['title','caption','date']);
  const relationships=all('relationships'),people=all('people').map(versioned),byId=new Map(people.map(p=>[p.id,p]));
  if(section==='family'){const parentIds=new Set(relationships.filter(r=>r.type==='parent'&&r.toId===p.id).map(r=>r.fromId));const siblingIds=new Set(relationships.filter(r=>r.type==='parent'&&parentIds.has(r.fromId)&&r.toId!==p.id).map(r=>r.toId));const rels=relationships.filter(r=>r.fromId===p.id||r.toId===p.id).map(versioned);return send({person:p,siblings:[...siblingIds].map(id=>byId.get(id)),parents:rels.filter(r=>r.type==='parent'&&r.toId===p.id).map(r=>byId.get(r.fromId)),children:rels.filter(r=>r.type==='parent'&&r.fromId===p.id).map(r=>byId.get(r.toId)),partners:rels.filter(r=>r.type==='partner').map(r=>byId.get(r.fromId===p.id?r.toId:r.fromId)),relatives:rels.filter(r=>!['parent','partner'].includes(r.type)).map(r=>({person:byId.get(r.fromId===p.id?r.toId:r.fromId),relationship:r})),relationships:rels});}
  const direction=url.searchParams.get('direction')||'ancestors',rawDepth=url.searchParams.get('depth')||'3';
  if(!['ancestors','descendants'].includes(direction))fail('direction must be ancestors or descendants.');
  if(!/^[0-8]$/.test(rawDepth))fail('depth must be an integer from 0 to 8.');
  const depth=Number(rawDepth),ids=new Set([p.id]),rels=new Map();let frontier=[p.id],truncated=false;
  for(let level=0;level<depth&&frontier.length;level++){const next=[];for(const id of frontier){for(const r of relationships.filter(r=>r.type==='parent'&&(direction==='ancestors'?r.toId===id:r.fromId===id))){const other=direction==='ancestors'?r.fromId:r.toId;if(!ids.has(other)){if(ids.size>=1000){truncated=true;continue;}ids.add(other);next.push(other);}rels.set(r.id,versioned(r));}}frontier=next;}
  return send({rootId:p.id,direction,depth,people:[...ids].map(id=>byId.get(id)),relationships:[...rels.values()],truncated});
 }
 if(personRoute&&!personRoute[2]&&method==='PATCH'){
  const old=required('people',personRoute[1]),input=plain(await body(req));validatePerson(input);input.version=checkVersion(input,old);return send(updatePerson(input,old.id));
 }
 const attach=/^\/people\/([\w-]+)\/sources\/([\w-]+)$/.exec(route);
 if(attach&&method==='PUT'){
  const input=plain(await body(req)),p=required('people',attach[1]);required('sources',attach[2]);fields(input,['version']);checkVersion(input,p);
  if(!p.sourceIds.includes(attach[2])){p.sourceIds.push(attach[2]);p.version++;p.updatedAt=new Date().toISOString();put('people',p);}return send(p);
 }
 const collection=/^\/(relationships|sources|media|documents)$/.exec(route);
 if(collection&&method==='GET'){
  const kind=collection[1];let items=all(kind),personId=url.searchParams.get('personId');
  if(personId){const p=required('people',personId);if(kind==='relationships')items=items.filter(r=>r.fromId===p.id||r.toId===p.id);else if(kind==='sources')items=items.filter(s=>p.sourceIds.includes(s.id));else if(kind==='media')items=items.filter(m=>m.personIds.includes(p.id));else fail('personId is not a document filter.');}
  if(kind==='relationships'&&url.searchParams.has('type'))items=items.filter(r=>r.type===url.searchParams.get('type'));
  if(kind==='media'&&url.searchParams.has('kind'))items=items.filter(m=>m.kind===url.searchParams.get('kind'));
  items=items.map(kind==='media'?mediaItem:kind==='documents'?d=>({...d,url:`/documents/${encodeURIComponent(d.filename)}`}):versioned);
  return list(items,['name','title','notes','caption','date','type','description']);
 }
 const detail=/^\/(relationships|sources|media|documents)\/([\w.-]+)$/.exec(route);
 if(detail&&method==='GET'){const item=required(detail[1],detail[2]);return send(detail[1]==='media'?mediaItem(item):detail[1]==='documents'?{...item,url:`/documents/${encodeURIComponent(item.filename)}`}:item);}
 if(detail&&method==='PATCH'&&detail[1]!=='documents'){
  const kind=detail[1],input=plain(await body(req)),old=required(kind,detail[2]);
  const allowed=kind==='relationships'?['type','fromId','toId','status','note','marriageDate','marriageNote','version']:kind==='sources'?['title','url','type','notes','locator','version']:['title','caption','date','kind','personIds','version'];
  fields(input,allowed);checkVersion(input,old);const item={...old};
  for(const key of allowed.filter(f=>f!=='version'&&f!=='personIds'))if(has(input,key))item[key]=str(input[key],key,key==='notes'?20000:key==='caption'?5000:['note','url','marriageNote'].includes(key)?2000:key==='marriageDate'?200:key==='title'?300:500);
  if(kind==='sources'){if(!item.title?.trim())fail('title cannot be empty.');if(has(input,'url')&&input.url){try{const url=new URL(input.url);if(!['http:','https:'].includes(url.protocol))throw Error();}catch{fail('url must be a valid http or https URL.');}}}
  if(kind==='relationships')validateRelationship(item,all('people'),all('relationships').filter(r=>r.id!==item.id));
  if(kind==='media'&&has(input,'personIds')){if(!Array.isArray(input.personIds)||!input.personIds.length||input.personIds.length>100||input.personIds.some(id=>typeof id!=='string'||!get('people',id)))fail('personIds must contain 1–100 existing person IDs.');item.personIds=[...new Set(input.personIds)];}
  if(kind==='media'&&has(input,'kind')){const image=/\.(jpg|jpeg|png|webp|gif|avif|heic|heif)$/i.test(old.filename);if(!['photo','video','document'].includes(item.kind)||(image?!['photo','document'].includes(item.kind):item.kind!==old.kind))fail('Images may be classified as photo or document; video and PDF types cannot be changed.');}
  item.version++;item.updatedAt=new Date().toISOString();
  transaction(()=>{put(kind,item);if(kind==='media')for(const id of old.personIds.filter(id=>item.kind!=='photo'||!item.personIds.includes(id))){const p=get('people',id);if(p?.coverMediaId===item.id){p.coverMediaId='';p.version++;p.updatedAt=item.updatedAt;put('people',p);}}});
  return send(kind==='media'?mediaItem(item):item);
 }
 // Migration stories are first-class records: linked evidence, no inferred ancestry.
 const journeyRoute=/^\/journeys(?:\/([\w-]+))?$/.exec(route);
 if(journeyRoute){
  const id=journeyRoute[1];
  if(method==='GET'){
   if(id)return send(required('journeys',id));
   let items=all('journeys').map(versioned);
   const personId=url.searchParams.get('personId');if(personId){required('people',personId);items=items.filter(j=>j.personIds.includes(personId));}
   const branch=url.searchParams.get('branch');if(branch)items=items.filter(j=>j.branch===branch);
   return list(items,['title','branch','period','origin','destination','summary','story','nameHistory','questions']);
  }
  if((method==='POST'&&!id)||(method==='PATCH'&&id)){
   const input=plain(await body(req)),old=id?required('journeys',id):null;
   const lengths={title:300,branch:120,period:200,origin:500,destination:500,status:100,summary:2000,story:30000,nameHistory:20000,questions:10000};
   fields(input,[...Object.keys(lengths),'personIds','sourceIds','mediaIds','events',...(old?['version']:[])]);
   if(old)checkVersion(input,old);
   const item=old?{...old}:{id:randomUUID(),personIds:[],sourceIds:[],mediaIds:[],events:[]};
   for(const [key,max] of Object.entries(lengths))if(has(input,key))item[key]=str(input[key],key,max);else if(!old)item[key]='';
   if(!item.title)fail('title cannot be empty.');
   if(!['Original record','Census estimate','Family recollection','Research in progress','Compiled lead'].includes(item.status))fail('Choose a supported journey evidence status.');
   for(const [key,kind] of [['personIds','people'],['sourceIds','sources'],['mediaIds','media']])if(has(input,key)){
    if(!Array.isArray(input[key])||input[key].length>100||input[key].some(id=>typeof id!=='string'||!get(kind,id)))fail(`${key} must contain at most 100 existing ${kind} IDs.`);
    item[key]=[...new Set(input[key])];
   }
   if(!item.personIds.length)fail('A journey must link to at least one existing person.');
   if(has(input,'events')){
    if(!Array.isArray(input.events)||input.events.length>60)fail('events must contain at most 60 timeline entries.');
    item.events=input.events.map(event=>{fields(event,['date','title','detail','evidence']);const result={};for(const key of ['date','title','detail','evidence'])result[key]=str(event[key]??'',key,key==='detail'?5000:key==='title'?300:200);if(!result.title)fail('Each timeline event needs a title.');return result;});
   }
   item.version=(old?.version||0)+1;item.updatedAt=new Date().toISOString();put('journeys',item);
   if(!old)res.setHeader('Location',base+'/journeys/'+item.id);return send(item,old?200:201);
  }
  fail('API endpoint or HTTP method not found.',404);
 }
 // One military research dossier per person, including explicit search limitations.
 const militaryRoute=/^\/military(?:\/([\w-]+))?$/.exec(route);
 if(militaryRoute){
  const id=militaryRoute[1],decorate=m=>({...versioned(m),personName:get('people',m.personId)?.name||''});
  if(method==='GET'){
   if(id)return send(decorate(required('military',id)));
   let items=all('military').map(decorate).sort((a,b)=>a.personName.localeCompare(b.personName));
   const personId=url.searchParams.get('personId');if(personId){required('people',personId);items=items.filter(m=>m.personId===personId);}
   for(const key of ['status','branch','conflict'])if(url.searchParams.has(key))items=items.filter(m=>m[key]===url.searchParams.get(key));
   return list(items,['personName','status','branch','rank','unit','serviceDates','conflict','theater','summary','story','researchNotes','nextSteps']);
  }
  if((method==='POST'&&!id)||(method==='PATCH'&&id)){
   const input=plain(await body(req)),old=id?required('military',id):null;
   const lengths={personId:200,status:100,branch:300,rank:300,unit:1000,serviceDates:500,conflict:500,theater:1000,summary:2500,story:30000,researchNotes:30000,nextSteps:10000,searchState:200,reviewedAt:100};
   fields(input,[...Object.keys(lengths),'sourceIds','mediaIds','events','queries',...(old?['version']:[])]);
   if(old)checkVersion(input,old);
   const item=old?{...old}:{id:randomUUID(),sourceIds:[],mediaIds:[],events:[],queries:[]};
   for(const [key,max] of Object.entries(lengths))if(has(input,key))item[key]=str(input[key],key,max);else if(!old)item[key]='';
   if(!get('people',item.personId))fail('personId must identify an existing person.');
   if(all('military').some(m=>m.personId===item.personId&&m.id!==item.id))fail('This person already has a military research record. Read and update it instead.',409);
   if(!['Record-supported service','Family-reported service','Draft registration only','Possible service match','No verified service match','Identity needs clarification'].includes(item.status))fail('Choose a supported military evidence status.');
   for(const [key,kind] of [['sourceIds','sources'],['mediaIds','media']])if(has(input,key)){
    if(!Array.isArray(input[key])||input[key].length>100||input[key].some(id=>typeof id!=='string'||!get(kind,id)))fail(`${key} must contain at most 100 existing ${kind} IDs.`);
    item[key]=[...new Set(input[key])];
   }
   if(has(input,'queries')){if(!Array.isArray(input.queries)||input.queries.length>100)fail('queries must contain at most 100 search strings.');item.queries=input.queries.map(q=>str(q,'query',2000));}
   if(has(input,'events')){
    if(!Array.isArray(input.events)||input.events.length>60)fail('events must contain at most 60 timeline entries.');
    item.events=input.events.map(e=>{fields(e,['date','title','detail','evidence']);const result={};for(const key of ['date','title','detail','evidence'])result[key]=str(e[key]??'',key,key==='detail'?5000:key==='title'?300:200);if(!result.title)fail('Each timeline event needs a title.');return result;});
   }
   item.version=(old?.version||0)+1;item.updatedAt=new Date().toISOString();put('military',item);
   if(!old)res.setHeader('Location',base+'/military/'+item.id);return send(decorate(item),old?200:201);
  }
  fail('API endpoint or HTTP method not found.',404);
 }
 if(route==='/library'&&method==='GET')return list(ctx.library(),['text']);
 if(route==='/export'&&method==='GET'){res.setHeader('Content-Disposition','attachment; filename="family-archive-export.json"');return send({exportedAt:new Date().toISOString(),people:all('people').map(versioned),relationships:all('relationships').map(versioned),sources:all('sources').map(versioned),media:all('media').map(mediaItem),documents:all('documents'),documentInbox:all('documentInbox'),journeys:all('journeys').map(versioned),military:all('military').map(versioned)});}
 // Reuse the website's established create/upload implementation, with stricter
 // machine-facing input validation. The request body is read only once.
 if(method==='POST'&&['/people','/relationships','/sources','/media'].includes(route)){
  if(route!=='/media'){
   const input=plain(await body(req));
   if(route==='/people')validatePerson(input,true);
   if(route==='/relationships'){fields(input,['type','fromId','toId','status','note','marriageDate','marriageNote']);for(const key of ['type','fromId','toId'])if(typeof input[key]!=='string')fail(`${key} is required.`);for(const key of ['status','note','marriageDate','marriageNote'])if(has(input,key))str(input[key],key,['note','marriageNote'].includes(key)?2000:key==='marriageDate'?200:120);}
   if(route==='/sources'){fields(input,['personId','title','url','type','notes']);for(const key of ['personId','title'])if(typeof input[key]!=='string')fail(`${key} is required.`);for(const key of ['title','url','type','notes'])if(has(input,key))str(input[key],key,key==='notes'?5000:key==='url'?2000:300);if(input.url){try{const url=new URL(input.url);if(!['http:','https:'].includes(url.protocol))throw Error();}catch{fail('url must be a valid http or https URL.');}}}
   req.apiInput=input;
  }
  url.pathname='/api'+route;res.apiCollectionLocation=base+route;return false;
 }
 fail('API endpoint or HTTP method not found.',404);
}
