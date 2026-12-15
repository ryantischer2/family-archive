import {randomUUID} from 'node:crypto';

export const researchStatuses=['ready','in-progress','advanced','waiting','resolved'];
const normalize=value=>String(value||'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
export const leadKey=lead=>[...[...new Set(lead.personIds)].sort(),normalize(lead.question)].join('|');
const searchKey=s=>[s.repository,s.query,s.scope].map(normalize).join('|');
export function researchPlan(leads,limit=5){
 const available=leads.filter(l=>['ready','advanced'].includes(l.status)&&l.nextRecord?.trim());
 const chosen=[],counts=new Map();
 while(available.length&&chosen.length<limit){
  available.sort((a,b)=>{
   const group=l=>l.side||l.branch||'Unassigned';
   const score=l=>(l.priority||3)*4+(l.expectedValue||3)*3+(l.access||3)*2-(l.effort||3)*2-(counts.get(group(l))||0)*100;
   return score(b)-score(a)||String(a.lastAttemptAt||'').localeCompare(b.lastAttemptAt||'')||a.id.localeCompare(b.id);
  });
  const next=available.shift(),group=next.side||next.branch||'Unassigned';counts.set(group,(counts.get(group)||0)+1);chosen.push(next);
 }
 return chosen;
}

export function createResearchQueue({get,all,put,transaction,json,body,error}){
 const fail=(message,status=400)=>{throw error(message,status);};
 const required=(kind,id)=>get(kind,id)||fail('Research record not found.',404);
 const str=(v,key,max)=>{if(typeof v!=='string'||v.length>max)fail(`${key} must be text of at most ${max} characters.`);return v.trim();};
 const fields=(o,keys)=>{if(!o||typeof o!=='object'||Array.isArray(o))fail('Send a JSON object.');for(const k of Object.keys(o))if(!keys.includes(k))fail('Unknown or read-only field: '+k);};
 const version=(input,old,req)=>{const header=req.headers['if-match'];if(header&&!/^("[1-9]\d*"|[1-9]\d*)$/.test(header))fail('If-Match must contain a numeric version.');const n=header?Number(header.replaceAll('"','')):input.version;if(n===undefined)fail('Supply the current version.',428);if(!Number.isSafeInteger(n)||n<1)fail('Invalid version.');if(header&&input.version!==undefined&&input.version!==n)fail('Conflicting versions.');if(n!==old.version)fail('This research record changed. Read it again and reconcile.',409);};
 const refs=(values,kind,key,max=100)=>{if(!Array.isArray(values)||values.length>max||values.some(id=>typeof id!=='string'||!get(kind,id)))fail(`${key} must identify existing ${kind} records.`);return [...new Set(values)];};
 const limits={question:500,branch:120,side:120,nextRecord:5000,knownEvidence:20000,blocker:5000,summary:5000,notes:20000,changedConditions:3000};
 function inputLead(input,old){
  fields(input,[...Object.keys(limits),'personIds','priority','expectedValue','access','effort','status','parentLeadId',...(old?['version']:[])]);
  const item=old?{...old}:{id:randomUUID(),question:'',branch:'',side:'',nextRecord:'',knownEvidence:'',blocker:'',summary:'',notes:'',changedConditions:'',personIds:[],priority:3,expectedValue:3,access:3,effort:3,status:'ready',parentLeadId:'',attempts:[],createdAt:new Date().toISOString(),lastAttemptAt:'',processingStartedAt:'',runId:''};
  for(const [key,max]of Object.entries(limits))if(Object.hasOwn(input,key))item[key]=str(input[key],key,max);
  for(const key of ['priority','expectedValue','access','effort'])if(Object.hasOwn(input,key)){if(!Number.isInteger(input[key])||input[key]<1||input[key]>5)fail(`${key} must be 1–5.`);item[key]=input[key];}
  if(input.personIds!==undefined)item.personIds=refs(input.personIds,'people','personIds');
  if(!item.question||!item.personIds.length)fail('A research question and at least one person are required.');
  if(input.parentLeadId!==undefined){item.parentLeadId=str(input.parentLeadId,'parentLeadId',100);if(item.parentLeadId){required('researchLeads',item.parentLeadId);if(item.parentLeadId===item.id)fail('A lead cannot follow itself.');}}
  if(input.status!==undefined){if(!researchStatuses.includes(input.status))fail('Choose a supported research status.');item.status=input.status;}
  if(item.status==='in-progress'&&old?.status==='in-progress')fail('An active lead is claimed. Record its attempt or finish its research run.',409);
  if(!old&&['in-progress','resolved'].includes(item.status))fail('Create a ready, advanced, or waiting lead; resolve it through a sourced attempt.');
  if(old&&item.status==='resolved'&&old.status!=='resolved')fail('Resolve a question through a sourced research attempt.');
  if(item.status==='in-progress'){item.processingStartedAt=new Date().toISOString();item.runId='';}
  if(['ready','advanced'].includes(item.status)&&!item.nextRecord)fail('An actionable lead needs the next record or search.');
  if(item.status==='waiting'&&!item.blocker)fail('Explain what is blocking the research.');
  if(old?.status==='waiting'&&['ready','advanced','in-progress'].includes(item.status)&&!input.changedConditions?.trim())fail('Describe the new evidence, access, or strategy before reopening a waiting lead.');
  if(old?.status==='in-progress'&&item.status!=='in-progress'){
   if(old.runId||item.status!=='ready'||!input.changedConditions?.trim())fail('Finish the claimed lead with a research attempt or stop its run.');
   item.processingStartedAt='';item.runId='';
  }
  if(all('researchLeads').some(l=>l.id!==item.id&&leadKey(l)===leadKey(item)))fail('This person and research question already have a lead.',409);
  item.version=(old?.version||0)+1;item.updatedAt=new Date().toISOString();return item;
 }
 function page(items,url){
  const number=(key,defaultValue,max)=>{const raw=url.searchParams.get(key);if(raw===null)return defaultValue;if(!/^\d+$/.test(raw)||Number(raw)>max)fail('Invalid '+key);return Number(raw);};
  const limit=number('limit',50,500),offset=number('offset',0,Number.MAX_SAFE_INTEGER);if(limit<1)fail('Invalid limit.');
  return {items:items.slice(offset,offset+limit),total:items.length,limit,offset};
 }
 async function handle(req,res,url){
  const route=url.pathname.replace(/^\/api\/v1/,''),method=req.method;
  if(!/^\/research-(leads|runs|plan|stats)(\/|$)/.test(route))return false;
  const send=(item,status=200)=>{json(res,status,item);return true;};
  if(route==='/research-stats'&&method==='GET'){
   const leads=all('researchLeads'),attempts=leads.flatMap(l=>l.attempts||[]),runs=all('researchRuns').sort((a,b)=>b.startedAt.localeCompare(a.startedAt));
   return send({counts:Object.fromEntries(researchStatuses.map(s=>[s,leads.filter(l=>l.status===s).length])),attempts:attempts.length,sourcedProgress:attempts.filter(a=>['advanced','resolved'].includes(a.outcome)&&a.sourceIds.length).length,lastRun:runs[0]||null});
  }
  if(route==='/research-plan'&&method==='GET')return send({items:researchPlan(all('researchLeads')),limit:5,explanation:'Up to five actionable questions, ranked by payoff and access, balanced across family sides. Waiting and claimed leads are excluded.'});
  if(route==='/research-leads'&&method==='GET'){
   let items=all('researchLeads');for(const key of ['status','side','branch'])if(url.searchParams.has(key))items=items.filter(l=>l[key]===url.searchParams.get(key));
   const id=url.searchParams.get('personId');if(id)items=items.filter(l=>l.personIds.includes(id));const q=(url.searchParams.get('q')||'').toLowerCase();if(q)items=items.filter(l=>[l.question,l.branch,l.side,l.summary,l.nextRecord,...l.personIds.map(id=>get('people',id)?.name)].join(' ').toLowerCase().includes(q));
   items.sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));return send(page(items,url));
  }
  if(route==='/research-leads'&&method==='POST'){const item=inputLead(await body(req));put('researchLeads',item);res.setHeader('Location','/api/v1/research-leads/'+item.id);return send(item,201);}
  const leadRoute=/^\/research-leads\/([\w-]+)(?:\/(attempts))?$/.exec(route);
  if(leadRoute){
   let old=required('researchLeads',leadRoute[1]);
   if(method==='GET'&&!leadRoute[2])return send(old);
   if(method==='PATCH'&&!leadRoute[2]){const input=await body(req);old=required('researchLeads',leadRoute[1]);version(input,old,req);const item=inputLead(input,old);put('researchLeads',item);return send(item);}
   if(method==='POST'&&leadRoute[2]){
    const input=await body(req);old=required('researchLeads',leadRoute[1]);fields(input,['version','outcome','summary','details','searches','sourceIds','mediaIds','followUpIds','verification','nextRecord','blocker','changedConditions']);version(input,old,req);
    if(old.status!=='in-progress')fail('Claim the lead before recording a research attempt.',409);
    if(!['advanced','resolved','waiting','no-match'].includes(input.outcome))fail('Choose a research outcome.');
    const summary=str(input.summary,'summary',5000),details=str(input.details||'','details',30000),verification=str(input.verification||'','verification',5000),changedConditions=str(input.changedConditions||'','changedConditions',3000);
    if(!summary)fail('Describe the research outcome.');
    if(!Array.isArray(input.searches)||!input.searches.length||input.searches.length>40)fail('Record 1–40 searches with their scope.');
    const searches=input.searches.map(s=>{fields(s,['repository','query','scope','url','result']);const r={};for(const k of ['repository','query','scope','url','result'])r[k]=str(s[k]||'',k,k==='scope'||k==='result'?5000:2000);if(!r.repository||!r.query||!r.scope||!r.result)fail('Each search needs repository, query, scope, and result.');if(r.url&&!/^https?:\/\//i.test(r.url))fail('Use an http/https source URL.');return r;});
    const prior=new Set((old.attempts||[]).flatMap(a=>a.searches||[]).map(searchKey));if(!changedConditions&&searches.some(s=>prior.has(searchKey(s))))fail('This search was already attempted. Explain changed evidence, access, or scope before repeating it.',409);
    const sourceIds=refs(input.sourceIds||[],'sources','sourceIds'),mediaIds=refs(input.mediaIds||[],'media','mediaIds'),followUpIds=refs(input.followUpIds||[],'researchLeads','followUpIds');
    if(followUpIds.includes(old.id))fail('A lead cannot follow itself.');
    if(['advanced','resolved'].includes(input.outcome)){
     if(!sourceIds.length||!verification)fail('Progress requires source citations and a saved-results verification note.');
     if(sourceIds.some(id=>!old.personIds.some(pid=>get('people',pid)?.sourceIds.includes(id))))fail('Attach the cited evidence to a linked live profile first.');
    }
    if(mediaIds.some(id=>!get('media',id).personIds.some(pid=>old.personIds.includes(pid))))fail('Supporting media must be tagged to a person on this lead.');
    const nextRecord=str(input.nextRecord??old.nextRecord,'nextRecord',5000),blocker=str(input.blocker||'','blocker',5000);
    if(input.outcome==='advanced'&&!nextRecord)fail('Describe the next record for an advanced lead.');
    if(input.outcome==='waiting'&&!blocker)fail('Explain the access or evidence blocker.');
    const at=new Date().toISOString(),attempt={id:randomUUID(),at,outcome:input.outcome,summary,details,searches,sourceIds,mediaIds,followUpIds,verification,changedConditions,runId:old.runId||''};
    const item={...old,status:input.outcome==='no-match'?'waiting':input.outcome,summary,nextRecord,blocker:input.outcome==='no-match'?(blocker||'Search scope exhausted. New evidence, access, or a different strategy is needed.'):blocker,attempts:[...(old.attempts||[]),attempt],lastAttemptAt:at,processingStartedAt:'',runId:'',version:old.version+1,updatedAt:at};
    if(item.attempts.length>200)fail('This lead reached its history limit; create a more specific follow-up question.');
    put('researchLeads',item);return send(item,201);
   }
  }
  if(route==='/research-runs'&&method==='GET')return send(page(all('researchRuns').sort((a,b)=>b.startedAt.localeCompare(a.startedAt)),url));
  if(route==='/research-runs'&&method==='POST'){
   const input=await body(req);fields(input,['limit','recover']);const limit=input.limit??5;if(!Number.isInteger(limit)||limit<1||limit>5)fail('A cycle must contain 1–5 leads.');if(input.recover!==undefined&&typeof input.recover!=='boolean')fail('recover must be true or false.');
   const active=all('researchRuns').filter(r=>r.status==='running');if(active.some(r=>Date.now()-Date.parse(r.startedAt)<86400000)||active.length&&!input.recover)fail('A research cycle is already running. Recover it only after 24 hours.',409);
   const id=randomUUID(),at=new Date().toISOString();let run;
   transaction(()=>{
    for(const r of active){for(const lid of r.leadIds){const l=get('researchLeads',lid);if(l?.status==='in-progress'&&l.runId===r.id)put('researchLeads',{...l,status:'ready',runId:'',processingStartedAt:'',version:l.version+1,updatedAt:at});}put('researchRuns',{...r,status:'stopped',finishedAt:at,notes:'Recovered after more than 24 hours; unfinished leads released.',version:r.version+1,updatedAt:at});}
    const leads=researchPlan(all('researchLeads'),limit);if(!leads.length)fail('No actionable research leads. Waiting questions need new evidence or access.',409);
    run={id,status:'running',startedAt:at,finishedAt:'',leadIds:leads.map(l=>l.id),notes:'',version:1,updatedAt:at};
    for(const l of leads)put('researchLeads',{...l,status:'in-progress',runId:id,processingStartedAt:at,version:l.version+1,updatedAt:at});put('researchRuns',run);
   });return send(run,201);
  }
  const runRoute=/^\/research-runs\/([\w-]+)$/.exec(route);
  if(runRoute){let old=required('researchRuns',runRoute[1]);if(method==='GET')return send(old);
   if(method==='PATCH'){
    const input=await body(req);old=required('researchRuns',runRoute[1]);fields(input,['version','status','notes']);version(input,old,req);if(old.status!=='running')fail('This cycle is already finished.',409);if(!['completed','stopped'].includes(input.status))fail('Complete or stop the research cycle.');const notes=str(input.notes||'','notes',15000),at=new Date().toISOString();
    const pending=old.leadIds.map(id=>get('researchLeads',id)).filter(l=>l.status==='in-progress'&&l.runId===old.id);if(input.status==='completed'&&pending.length)fail('Record an outcome for every claimed lead before completing the cycle.');
    if(input.status==='completed'&&old.leadIds.some(id=>!(get('researchLeads',id).attempts||[]).some(a=>a.runId===old.id)))fail('Every selected lead needs a research attempt for this cycle.');
    const item={...old,status:input.status,notes,finishedAt:at,version:old.version+1,updatedAt:at};
    transaction(()=>{for(const l of pending)put('researchLeads',{...l,status:'ready',runId:'',processingStartedAt:'',version:l.version+1,updatedAt:at});put('researchRuns',item);});return send(item);
   }
  }
  fail('Research endpoint or method not found.',404);
 }
 return {handle};
}
