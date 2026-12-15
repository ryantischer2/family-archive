#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const args=process.argv.slice(2),command=args.shift()||'help';
const take=(flag,fallback='')=>{const i=args.indexOf(flag);if(i<0)return fallback;const v=args[i+1];if(!v||v.startsWith('--'))throw Error('Missing '+flag);args.splice(i,2);return v;};
if(command==='help'){
 console.log('research-loop.mjs plan|start|context|attempt|finish --archive /path/to/archive [--origin http://127.0.0.1:4080] [--run ID] [--lead ID] [--input attempt.json] [--output /private/research/folder] [--limit 5] [--recover] [--stop] [--notes "Reason or summary"]\nEach mutation is issued once. Inspect live state after an uncertain POST.');process.exit(0);
}
const archive=path.resolve(take('--archive',process.cwd())),origin=take('--origin','http://127.0.0.1:4080');
const {FamilyArchiveAPI}=await import(pathToFileURL(path.join(archive,'client.mjs')).href),api=new FamilyArchiveAPI(origin);
const json=value=>console.log(JSON.stringify(value,null,2));
if(command==='plan'){const plan=await api.researchPlan();json({...plan,items:plan.items.map(({id,question,side,branch,status,nextRecord})=>({id,question,side,branch,status,nextRecord}))});}
else if(command==='start')json(await api.createResearchRun({limit:Number(take('--limit','5')),...(args.includes('--recover')?{recover:true}:{})}));
else if(command==='context'){
 const id=take('--run'),out=take('--output');if(!id||!out)throw Error('--run and --output outside version control are required');
 const run=await api.researchRun(id),leads=[];
 for(const id of run.leadIds){const lead=await api.researchLead(id),profiles=[];for(const personId of lead.personIds){const person=await api.person(personId),sources=[];for(const sid of person.sourceIds)sources.push(await api.source(sid));profiles.push({person,sources,media:await api.media({personId,limit:500})});}leads.push({lead,profiles});}
 fs.mkdirSync(out,{recursive:true});const file=path.join(out,'context-'+run.id+'.json');fs.writeFileSync(file,JSON.stringify({run,leads},null,2),{flag:'wx',mode:0o600});json({file,leads:leads.length});
}else if(command==='attempt'){
 const id=take('--lead'),inputFile=take('--input');if(!id||!inputFile)throw Error('--lead and --input are required');const input=JSON.parse(fs.readFileSync(inputFile,'utf8')),current=await api.researchLead(id);if(input.version!==undefined&&input.version!==current.version)throw Error('Attempt version is stale; reconcile the current lead before resubmitting.');json(await api.recordResearchAttempt(id,{...input,version:current.version}));
}else if(command==='finish'){
 const id=take('--run');if(!id)throw Error('--run is required');const notes=take('--notes'),stop=args.includes('--stop'),run=await api.researchRun(id);json(await api.updateResearchRun(id,{version:run.version,status:stop?'stopped':'completed',notes}));
}else throw Error('Unknown command: '+command);
