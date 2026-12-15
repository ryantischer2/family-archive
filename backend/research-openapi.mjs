export function addResearchOpenAPI(spec){
 const string=maxLength=>({type:'string',...(maxLength?{maxLength}:{})}),ref=name=>({$ref:'#/components/schemas/'+name});
 const object=(properties,required=[])=>({type:'object',properties,required,additionalProperties:false}),array=items=>({type:'array',items}),ids={type:'array',maxItems:100,items:string()},version={type:'integer',minimum:1};
 const status={type:'string',enum:['ready','in-progress','advanced','waiting','resolved']};
 const fields={question:string(500),personIds:{...ids,minItems:1},branch:string(120),side:string(120),nextRecord:string(5000),knownEvidence:string(20000),blocker:string(5000),summary:string(5000),notes:string(20000),changedConditions:string(3000),parentLeadId:string(100),status,...Object.fromEntries(['priority','expectedValue','access','effort'].map(k=>[k,{type:'integer',minimum:1,maximum:5}]))};
 const search=object({repository:string(2000),query:string(2000),scope:string(5000),url:string(2000),result:string(5000)},['repository','query','scope','result']);
 const attempt={version,outcome:{type:'string',enum:['advanced','resolved','waiting','no-match']},summary:string(5000),details:string(30000),searches:{type:'array',minItems:1,maxItems:40,items:search},sourceIds:ids,mediaIds:ids,followUpIds:ids,verification:string(5000),nextRecord:string(5000),blocker:string(5000),changedConditions:string(3000)};
 Object.assign(spec.components.schemas,{
  ResearchLead:object({id:string(),...fields,attempts:array(object({id:string(),at:string(),runId:string(),...Object.fromEntries(Object.entries(attempt).filter(([k])=>k!=='version'))})),version,createdAt:string(),updatedAt:string(),lastAttemptAt:string(),processingStartedAt:string(),runId:string()}),
  ResearchLeadCreate:object(fields,['question','personIds','nextRecord']),ResearchLeadPatch:object({...fields,version}),
  ResearchAttemptCreate:object(attempt,['version','outcome','summary','searches']),
  ResearchRun:object({id:string(),status:{type:'string',enum:['running','completed','stopped']},startedAt:string(),finishedAt:string(),leadIds:ids,notes:string(15000),version,updatedAt:string()}),
 });
 const response=schema=>({description:'Success',content:{'application/json':{schema}}}),error={description:'400 invalid input, 401 editor required, 404 missing record, 409 duplicate/stale/claimed/repeated search, 428 version required.'};
 const body=schema=>({required:true,content:{'application/json':{schema}}}),id={in:'path',name:'id',required:true,schema:string()},query=(name,schema)=>({in:'query',name,schema});
 const operation=(summary,schema,parameters=[],request)=>({summary,tags:['Research'],parameters,...(request?{requestBody:body(request)}:{}),responses:{[request&&summary.startsWith('Create')?201:200]:response(schema),default:error}});
 const page=schema=>object({items:array(schema),total:{type:'integer'},offset:{type:'integer'},limit:{type:'integer'}});
 Object.assign(spec.paths,{
  '/research-leads':{get:operation('Search persistent research questions',page(ref('ResearchLead')),['q','personId','side','branch','status'].map(k=>query(k,string())).concat([query('limit',{type:'integer',minimum:1,maximum:500}),query('offset',{type:'integer',minimum:0})])),post:operation('Create a deduplicated research question',ref('ResearchLead'),[],ref('ResearchLeadCreate'))},
  '/research-leads/{id}':{get:operation('Read a question and immutable attempt history',ref('ResearchLead'),[id]),patch:operation('Update or claim a question using its fresh version',ref('ResearchLead'),[id],ref('ResearchLeadPatch'))},
  '/research-leads/{id}/attempts':{post:{...operation('Create a sourced research attempt after verifying live profile saves',ref('ResearchLead'),[id],ref('ResearchAttemptCreate')),description:'Append once; no automatic POST retries. Claim first. Progress requires citations already attached to linked profiles and a verification note. A repeated search needs changedConditions. No-match becomes waiting.'}},
  '/research-plan':{get:operation('Preview up to five actionable leads balanced across family sides',object({items:array(ref('ResearchLead')),limit:{type:'integer'},explanation:string()}))},
  '/research-stats':{get:operation('Read queue counts and sourced research progress',{type:'object'})},
  '/research-runs':{get:operation('List bounded research cycles',page(ref('ResearchRun'))),post:{...operation('Create and atomically claim one bounded research cycle',ref('ResearchRun'),[],object({limit:{type:'integer',minimum:1,maximum:5,default:5},recover:{type:'boolean',description:'Recover only an active cycle older than 24 hours.'}})),description:'Only one active cycle at a time. The caller performs research through authorized tools; this endpoint does not call an AI vendor or schedule work.'}},
  '/research-runs/{id}':{get:operation('Read a research cycle',ref('ResearchRun'),[id]),patch:operation('Finish a fully attempted cycle or stop and release unfinished leads',ref('ResearchRun'),[id],object({version,status:{type:'string',enum:['completed','stopped']},notes:string(15000)},['version','status']))},
 });return spec;
}
