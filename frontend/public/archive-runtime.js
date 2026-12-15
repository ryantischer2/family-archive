import {buildFamilyDates} from './family-dates-model.js';
export const baseUrl=new URL('./',import.meta.url);
export const archivePath=value=>new URL(String(value).replace(/^\//,''),baseUrl).href;
const configResponse=await fetch(archivePath('archive-config.json'));
if(!configResponse.ok)throw Error('Archive configuration could not be loaded.');
export const archiveConfig=await configResponse.json();
let statePromise;
const demoState=()=>statePromise??=fetch(archivePath('demo/state.json')).then(r=>{if(!r.ok)throw Error('Demo data could not be loaded.');return r.json();});
const response=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
export async function archiveRequest(route,options={}){
 if(!archiveConfig.demo)return fetch(archivePath('api'+route),options);
 if(!['GET','HEAD'].includes(options.method||'GET'))return response({error:'This GitHub Pages example is read-only. Self-host Family Archive to save changes.'},405);
 const state=await demoState(),url=new URL(route,'https://demo.invalid'),path=url.pathname;
 if(path==='/state')return response(state);
 if(path==='/session')return response({editor:null});
 if(path==='/export')return response({exportedAt:new Date().toISOString(),...state});
 if(path==='/audit'||path==='/v1/audit')return response({items:state.audit||[],nextBefore:null,startedAt:'2026-12-13T00:00:00Z'});
 if(path==='/library')return response([]);
 if(path==='/v1/research-plan')return response({items:[],limit:5});
 if(path==='/v1/research-leads'||path==='/v1/research-runs')return response({items:[],total:0,offset:0,limit:50});
 if(path==='/v1/dates')return response(buildFamilyDates(state));
 if(path==='/openapi.json')return fetch(archivePath('api/openapi.json'));
 if(path==='/v1/health')return response({ok:true,demo:true,people:state.people.length});
 if(path==='/v1')return response({name:'Family Archive',demo:true,readOnly:true});
 if(path.startsWith('/v1/people/')&&!path.slice(11).includes('/')){const p=state.people.find(p=>p.id===decodeURIComponent(path.slice(11)));return p?response(p):response({error:'Person not found'},404);}
 if(path==='/v1/people'){
  const q=(url.searchParams.get('q')||'').toLowerCase(),items=state.people.filter(p=>[p.name,p.place,p.bio].join(' ').toLowerCase().includes(q));
  const offset=Math.max(0,Number(url.searchParams.get('offset'))||0),limit=Math.min(500,Math.max(1,Number(url.searchParams.get('limit'))||50));
  return response({items:items.slice(offset,offset+limit),total:items.length,offset,limit});
 }
 return response({error:'This endpoint requires the self-hosted server. The Pages demo provides browsing only.'},404);
}
