#!/usr/bin/env node
import {FamilyArchiveAPI} from '../client.mjs';
const api=new FamilyArchiveAPI(),[command,...args]=process.argv.slice(2);
const help=`Family Archive API client

Set FAMILY_ARCHIVE_URL to override http://127.0.0.1:4080.
Read commands:
  search <name or text>             Top 10 compact matches, names first
  people [query]                   Paginated people
  person <id>                      Complete profile with version
  family <id>                      Parents, partners, children
  tree <id> [ancestors|descendants] [depth 0-8]
  sources [query]                  Search citations
  source <id>                      Single citation with version
  relationships [personId]         Relationship edges
  relationship <id>                Single edge with version
  media [personId]                 Memory metadata
  memory <id>                      Single memory, file URL, version
  military [query]                 Search military history and review outcomes
  military-record <id>             Complete military dossier
  library [query]                  Search original archive pages
  export                           Complete JSON metadata export

Write commands read a JSON object from stdin:
  create-military
  update-military <id>              Supply current version in JSON
  create-person
  update-person <id>                Supply current version in JSON
  create-relationship
  update-relationship <id>          Supply current version in JSON
  create-source                    Include personId to attach it
  update-source <id>                Supply current version in JSON
  update-media <id>                 Supply current version in JSON
  attach-source <personId> <sourceId> <currentPersonVersion>
  upload <personId> <filePath> [title]

No automatic retries or destructive delete commands. API reference: /api/docs
`;
function need(value,label){if(!value)throw new Error(`${label} is required. Run with --help for usage.`);return value;}
async function input(){const chunks=[];let size=0;for await(const chunk of process.stdin){size+=chunk.length;if(size>1024*1024)throw new Error('JSON input exceeds 1 MB.');chunks.push(chunk);}const text=Buffer.concat(chunks).toString('utf8');if(!text.trim())throw new Error('Supply a JSON object on stdin.');try{const data=JSON.parse(text);if(!data||typeof data!=='object'||Array.isArray(data))throw Error();return data;}catch{throw new Error('stdin must contain a valid JSON object.');}}
try{
 let result;
 switch(command){
  case undefined:case '--help':case 'help':console.log(help);process.exit(0);break;
  case 'search':result=await api.people({q:args.join(' '),limit:10});break;
  case 'people':result=await api.people({q:args.join(' ')});break;
  case 'person':result=await api.person(need(args[0],'Person ID'));break;
  case 'family':result=await api.family(need(args[0],'Person ID'));break;
  case 'tree':result=await api.tree(need(args[0],'Person ID'),{direction:args[1]||'ancestors',depth:args[2]||3});break;
  case 'sources':result=await api.sources({q:args.join(' ')});break;
  case 'source':result=await api.source(need(args[0],'Source ID'));break;
  case 'relationships':result=await api.relationships({personId:args[0]});break;
  case 'relationship':result=await api.relationship(need(args[0],'Relationship ID'));break;
  case 'media':result=await api.media({personId:args[0]});break;
  case 'memory':result=await api.memory(need(args[0],'Media ID'));break;
  case 'military':result=await api.military({q:args.join(' ')});break;
  case 'military-record':result=await api.militaryRecord(need(args[0],'Military record ID'));break;
  case 'create-military':result=await api.createMilitary(await input());break;
  case 'update-military':result=await api.updateMilitary(need(args[0],'Military record ID'),await input());break;
  case 'library':result=await api.library({q:args.join(' ')});break;
  case 'export':result=await api.export();break;
  case 'create-person':result=await api.createPerson(await input());break;
  case 'update-person':result=await api.updatePerson(need(args[0],'Person ID'),await input());break;
  case 'create-source':result=await api.createSource(await input());break;
  case 'update-source':result=await api.updateSource(need(args[0],'Source ID'),await input());break;
  case 'create-relationship':result=await api.createRelationship(await input());break;
  case 'update-relationship':result=await api.updateRelationship(need(args[0],'Relationship ID'),await input());break;
  case 'update-media':result=await api.updateMedia(need(args[0],'Media ID'),await input());break;
  case 'attach-source':result=await api.attachSource(need(args[0],'Person ID'),need(args[1],'Source ID'),Number(need(args[2],'Current person version')));break;
  case 'upload':result=await api.upload(need(args[0],'Person ID'),need(args[1],'File path'),{title:args[2]});break;
  default:throw new Error(`Unknown command: ${command}. Run with --help.`);
 }
 console.log(JSON.stringify(result,null,2));
}catch(error){console.error(JSON.stringify({error:error.message,...(error.status?{status:error.status}:{})}));process.exitCode=1;}
