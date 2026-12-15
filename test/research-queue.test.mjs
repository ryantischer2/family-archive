import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {researchPlan} from '../backend/research-queue.mjs';
process.env.NODE_ENV='test';delete process.env.ARCHIVE_TEST_ALLOW_WRITES;
process.env.FAMILY_API_TOKEN='research-test-token';
const dir=mkdtempSync(path.join(tmpdir(),'family-research-test-'));process.env.DATA_DIR=dir;
const {server}=await import('../server.mjs');let base,personId,sourceId;
const call=async(route,method='GET',data,auth=true)=>{const r=await fetch(base+'/api/v1'+route,{method,headers:{...(auth?{Authorization:'Bearer research-test-token'}:{}),...(data?{'Content-Type':'application/json'}:{})},...(data?{body:JSON.stringify(data)}:{})});return {status:r.status,data:await r.json()};};
before(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));base='http://127.0.0.1:'+server.address().port;personId=(await call('/people','POST',{name:'Synthetic research subject'})).data.person.id;sourceId=(await call('/sources','POST',{personId,title:'Synthetic register citation',url:'https://example.org/register',type:'Test evidence'})).data.id;});
after(async()=>{await new Promise(r=>server.close(r));rmSync(dir,{recursive:true,force:true});});
const newLead=(n,extra={})=>call('/research-leads','POST',{question:'Question '+n+'?',personIds:[personId],nextRecord:'Original register '+n,side:n%2?'Side A':'Side B',...extra});
const attempt=(lead,outcome='advanced',extra={})=>({version:lead.version,outcome,summary:'A bounded research outcome.',details:'Synthetic evidence only.',searches:[{repository:'Example archive',query:lead.question,scope:'One original page inspected',url:'https://example.org/register',result:'Synthetic index entry; original detail pending.'}],sourceIds:[sourceId],verification:'Saved profile citation checked.',nextRecord:'Next exact register',...extra});

test('planner balances family sides and excludes waiting, resolved and claimed work',()=>{
 const make=(id,side,status='ready',priority=5)=>({id,side,status,priority,expectedValue:5,access:5,effort:1,nextRecord:'Register'});
 const result=researchPlan([make('a','A'),make('b','A'),make('c','B','ready',2),make('d','C','waiting'),make('e','B','resolved'),make('f','C','in-progress')],2);
 assert.deepEqual(result.map(l=>l.side),['A','B']);
});
test('queue protects writes, checks versions, rejects duplicate and invalid questions',async()=>{
 assert.equal((await newLead(1)).status,201);assert.equal((await newLead(1)).status,409);
 assert.equal((await call('/research-leads','POST',{question:'Unauthenticated',personIds:[personId],nextRecord:'Register'},false)).status,401);
 assert.equal((await newLead(2,{personIds:['missing']})).status,400);
 assert.equal((await newLead(2,{priority:6})).status,400);
 assert.equal((await newLead(2,{status:'resolved'})).status,400);
 const l=(await newLead(3)).data;
 assert.equal((await call('/research-leads/'+l.id,'PATCH',{nextRecord:'No version'})).status,428);
 assert.equal((await call('/research-leads/'+l.id,'PATCH',{version:l.version,nextRecord:'Updated'})).status,200);
 assert.equal((await call('/research-leads/'+l.id,'PATCH',{version:l.version,nextRecord:'Stale'})).status,409);
 assert.equal((await call('/research-leads/'+l.id,'PATCH',{version:2,attempts:[]})).status,400);
});
test('one atomic bounded cycle can run at a time and cannot finish without every attempted outcome',async()=>{
 const results=await Promise.all([call('/research-runs','POST',{limit:2}),call('/research-runs','POST',{limit:2})]);
 assert.deepEqual(results.map(r=>r.status).sort(),[201,409]);const run=results.find(r=>r.status===201).data;assert.equal(run.leadIds.length,2);
 assert.equal((await call('/research-runs/'+run.id,'PATCH',{version:run.version,status:'completed'})).status,400);
 for(const id of run.leadIds){const l=(await call('/research-leads/'+id)).data;assert.equal(l.status,'in-progress');
  assert.equal((await call('/research-leads/'+id+'/attempts','POST',attempt(l,'advanced',{sourceIds:[]}))).status,400);
  const saved=await call('/research-leads/'+id+'/attempts','POST',attempt(l));assert.equal(saved.status,201);assert.equal(saved.data.attempts[0].runId,run.id);
  assert.equal((await call('/research-leads/'+id+'/attempts','POST',attempt(l))).status,409);
 }
 const done=await call('/research-runs/'+run.id,'PATCH',{version:run.version,status:'completed',notes:'Both bounded attempts saved.'});assert.equal(done.status,200);
 assert.equal((await call('/research-runs/'+run.id,'PATCH',{version:done.data.version,status:'completed'})).status,409);
});
test('failed searches wait for changed conditions; repeated scope needs an explanation',async()=>{
 let l=(await newLead(40)).data;l=(await call('/research-leads/'+l.id,'PATCH',{version:l.version,status:'in-progress'})).data;
 l=(await call('/research-leads/'+l.id+'/attempts','POST',attempt(l,'no-match',{sourceIds:[],verification:''}))).data;assert.equal(l.status,'waiting');
 assert.equal((await call('/research-leads/'+l.id,'PATCH',{version:l.version,status:'ready'})).status,400);
 l=(await call('/research-leads/'+l.id,'PATCH',{version:l.version,status:'ready',changedConditions:'A newly opened register is now available.'})).data;
 l=(await call('/research-leads/'+l.id,'PATCH',{version:l.version,status:'in-progress'})).data;
 assert.equal((await call('/research-leads/'+l.id+'/attempts','POST',attempt(l))).status,409);
 const saved=await call('/research-leads/'+l.id+'/attempts','POST',attempt(l,'resolved',{changedConditions:'The same indexed page now includes the newly accessible original.'}));assert.equal(saved.status,201);assert.equal(saved.data.attempts.length,2);assert.equal(saved.data.status,'resolved');
});
test('claims handle concurrent writes and stop releases unfinished questions with an audit trail',async()=>{
 const l=(await newLead(50)).data;const results=await Promise.all([call('/research-leads/'+l.id,'PATCH',{version:l.version,status:'in-progress'}),call('/research-leads/'+l.id,'PATCH',{version:l.version,status:'in-progress'})]);assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
 await newLead(51);const run=(await call('/research-runs','POST',{limit:1})).data;
 assert.equal((await call('/research-runs','POST',{limit:1,recover:true})).status,409);
 const stopped=await call('/research-runs/'+run.id,'PATCH',{version:run.version,status:'stopped',notes:'Budget reached; no fabricated search result.'});assert.equal(stopped.status,200);assert.equal((await call('/research-leads/'+run.leadIds[0])).data.status,'ready');
 const audit=(await call('/audit?limit=100')).data.items;assert(audit.some(e=>e.kind==='researchLeads'));assert(audit.some(e=>e.kind==='researchRuns'));
 const exported=(await call('/export')).data;assert(exported.researchLeads.some(x=>x.id===l.id));assert(exported.researchRuns.some(x=>x.id===run.id));
 const spec=await(await fetch(base+'/api/openapi.json')).json();assert(spec.paths['/research-leads/{id}/attempts']);assert(spec.components.schemas.ResearchLead);
});
