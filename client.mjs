import { createReadStream, statSync, readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export class ArchiveApiError extends Error {
 constructor(message,status){super(message);this.name='ArchiveApiError';this.status=status;}
}

/** Small Node.js client; all access goes through the live site's versioned API. */
export class FamilyArchiveAPI {
 constructor(baseUrl=process.env.FAMILY_ARCHIVE_URL||'http://127.0.0.1:4080'){
  const base=new URL(baseUrl);if(!['http:','https:'].includes(base.protocol))throw new Error('Use an http or https archive URL.');
  this.baseUrl=baseUrl.replace(/\/$/,'').replace(/\/api\/v1$/,'');
  this.apiToken=process.env.FAMILY_ARCHIVE_API_TOKEN||'';
  const localAccess=process.env.FAMILY_ARCHIVE_ACCESS_FILE||path.join(path.dirname(fileURLToPath(import.meta.url)),'data','family-access.json');
  if(!this.apiToken&&['127.0.0.1','localhost','[::1]'].includes(base.hostname)&&base.port==='4080'&&existsSync(localAccess))this.apiToken=JSON.parse(readFileSync(localAccess,'utf8')).apiToken;
 }
 async request(method,route,{query={},json:input,raw,headers={}}={}){
  const url=new URL(this.baseUrl+'/api/v1'+route);
  for(const [key,value] of Object.entries(query))if(value!==undefined&&value!==null)url.searchParams.set(key,String(value));
  const options={method,headers:{...headers},signal:AbortSignal.timeout(raw?20*60*1000:30000)};
  if(this.apiToken)options.headers.Authorization='Bearer '+this.apiToken;
  if(input!==undefined){options.headers['Content-Type']='application/json';options.body=JSON.stringify(input);}
  if(raw){options.headers['Content-Type']='application/octet-stream';options.body=raw;options.duplex='half';}
  // Deliberately no automatic retries: POST is not idempotent, and updates may conflict.
  const response=await fetch(url,options);let data;try{data=await response.json();}catch{throw new ArchiveApiError('The archive returned a non-JSON response.',response.status);}
  if(!response.ok)throw new ArchiveApiError(data.error||'Archive request failed.',response.status);
  return data;
 }
 researchLeads(query={}){return this.request('GET','/research-leads',{query});}
 researchLead(id){return this.request('GET','/research-leads/'+encodeURIComponent(id));}
 createResearchLead(input){return this.request('POST','/research-leads',{json:input});}
 updateResearchLead(id,input){return this.request('PATCH','/research-leads/'+encodeURIComponent(id),{json:input});}
 recordResearchAttempt(id,input){return this.request('POST','/research-leads/'+encodeURIComponent(id)+'/attempts',{json:input});}
 researchPlan(){return this.request('GET','/research-plan');}
 researchStats(){return this.request('GET','/research-stats');}
 researchRuns(query={}){return this.request('GET','/research-runs',{query});}
 researchRun(id){return this.request('GET','/research-runs/'+encodeURIComponent(id));}
 createResearchRun(input={limit:5}){return this.request('POST','/research-runs',{json:input});}
 updateResearchRun(id,input){return this.request('PATCH','/research-runs/'+encodeURIComponent(id),{json:input});}
 people(query={}){return this.request('GET','/people',{query});}
 documentInbox(query={}){return this.request('GET','/document-inbox',{query});}
 inboxDocument(id){return this.request('GET','/document-inbox/'+encodeURIComponent(id));}
 updateInboxDocument(id,input){return this.request('PATCH','/document-inbox/'+encodeURIComponent(id),{json:input});}
 uploadDocument(filePath,metadata={}){const size=statSync(filePath).size;if(size>100*1024*1024)throw new Error('Maximum document size is 100 MB.');return this.request('POST','/document-inbox',{query:{...metadata,name:path.basename(filePath)},raw:createReadStream(filePath),headers:{'Content-Length':String(size)}});}
 dates(){return this.request('GET','/dates');}
 person(id){return this.request('GET','/people/'+encodeURIComponent(id));}
 family(id){return this.request('GET',`/people/${encodeURIComponent(id)}/family`);}
 tree(id,query={}){return this.request('GET',`/people/${encodeURIComponent(id)}/tree`,{query});}
 createPerson(input){return this.request('POST','/people',{json:input});}
 updatePerson(id,input){return this.request('PATCH','/people/'+encodeURIComponent(id),{json:input});}
 sources(query={}){return this.request('GET','/sources',{query});}
 source(id){return this.request('GET','/sources/'+encodeURIComponent(id));}
 createSource(input){return this.request('POST','/sources',{json:input});}
 updateSource(id,input){return this.request('PATCH','/sources/'+encodeURIComponent(id),{json:input});}
 attachSource(personId,sourceId,version){return this.request('PUT',`/people/${encodeURIComponent(personId)}/sources/${encodeURIComponent(sourceId)}`,{json:{version}});}
 relationships(query={}){return this.request('GET','/relationships',{query});}
 relationship(id){return this.request('GET','/relationships/'+encodeURIComponent(id));}
 createRelationship(input){return this.request('POST','/relationships',{json:input});}
 updateRelationship(id,input){return this.request('PATCH','/relationships/'+encodeURIComponent(id),{json:input});}
 media(query={}){return this.request('GET','/media',{query});}
 memory(id){return this.request('GET','/media/'+encodeURIComponent(id));}
 updateMedia(id,input){return this.request('PATCH','/media/'+encodeURIComponent(id),{json:input});}
 upload(personId,filePath,metadata={}){const size=statSync(filePath).size;if(size>512*1024*1024)throw new Error('Maximum upload size is 512 MB.');return this.request('POST','/media',{query:{...metadata,personId,name:path.basename(filePath)},raw:createReadStream(filePath),headers:{'Content-Length':String(size)}});}
 journeys(query={}){return this.request('GET','/journeys',{query});}
 journey(id){return this.request('GET','/journeys/'+encodeURIComponent(id));}
 createJourney(input){return this.request('POST','/journeys',{json:input});}
 updateJourney(id,input){return this.request('PATCH','/journeys/'+encodeURIComponent(id),{json:input});}
 military(query={}){return this.request('GET','/military',{query});}
 militaryRecord(id){return this.request('GET','/military/'+encodeURIComponent(id));}
 createMilitary(input){return this.request('POST','/military',{json:input});}
 updateMilitary(id,input){return this.request('PATCH','/military/'+encodeURIComponent(id),{json:input});}
 library(query={}){return this.request('GET','/library',{query});}
 export(){return this.request('GET','/export');}
}
