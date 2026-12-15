import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

// Own isolated project, volume and loopback port. Never touches a family deployment.
const project='family-archive-test-'+process.pid,port=process.env.CONTAINER_TEST_PORT||'4188';
const env={...process.env,ARCHIVE_PORT:port,ARCHIVE_BIND:'127.0.0.1'};
const compose=(args,options={})=>{
 const result=spawnSync('docker',['compose','-p',project,...args],{env,encoding:'utf8',stdio:options.capture?'pipe':'inherit'});
 if(result.status!==0)throw Error('Container command failed: '+args.join(' ')+(options.capture?'\n'+result.stderr:''));
 return result.stdout;
};
const base='http://127.0.0.1:'+port;
const seed=JSON.parse(readFileSync(new URL('../examples/lincoln/seed.json',import.meta.url)));
try{
 compose(['up','--build','-d','--wait','--wait-timeout','120']);
 const config=await(await fetch(base+'/archive-config.json')).json();assert.equal(config.demo,false);
 const health=await(await fetch(base+'/api/v1/health')).json();assert.equal(health.counts.people,seed.people.length);
 for(const file of ['/','/app.js','/research-queue.js','/research-queue.css','/family-map.js','/family-dates-model.js','/api/docs/','/api/openapi.json','/media/abraham-lincoln.jpg'])assert.equal((await fetch(base+file)).status,200,file);
 assert.equal((await fetch(base+'/api/v1/people',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'Unauthorized'})})).status,401);
 const access=JSON.parse(compose(['exec','-T','backend','node','-e',"process.stdout.write(require('fs').readFileSync('/data/family-access.json','utf8'))"],{capture:true}));
 const login=await fetch(base+'/api/session',{method:'POST',headers:{'Content-Type':'application/json',Origin:base},body:JSON.stringify({code:access.familyCode,personId:'abraham-lincoln'})});
 assert.equal(login.status,200);const cookie=login.headers.get('set-cookie').split(';')[0];assert.match(login.headers.get('set-cookie'),/HttpOnly/);
 const write=async(route,method,body)=>fetch(base+route,{method,headers:{'Content-Type':'application/json',Cookie:cookie,Origin:base},body:JSON.stringify(body)});
 const created=await write('/api/v1/people','POST',{name:'Container verification relative'});assert.equal(created.status,201,await created.clone().text());const child=(await created.json()).person;
 const patch=await write('/api/v1/people/'+child.id,'PATCH',{version:child.version,profession:'Container test'});assert.equal(patch.status,200);
 assert.equal((await write('/api/v1/people/'+child.id,'PATCH',{version:child.version,profession:'Stale'})).status,409);
 const leadResponse=await write('/api/v1/research-leads','POST',{question:'Which original supports this synthetic relationship?',personIds:[child.id],nextRecord:'Synthetic original register',side:'Example branch'});assert.equal(leadResponse.status,201,await leadResponse.clone().text());const lead=await leadResponse.json();
 assert.equal((await(await fetch(base+'/api/v1/research-plan')).json()).items[0].id,lead.id);
 const claim=await write('/api/v1/research-leads/'+lead.id,'PATCH',{version:lead.version,status:'in-progress'});assert.equal(claim.status,200);
 assert.equal((await write('/api/v1/research-leads/'+lead.id,'PATCH',{version:lead.version,status:'in-progress'})).status,409);
 const photo=readFileSync(new URL('../examples/lincoln/media/abraham-lincoln.jpg',import.meta.url));
 const upload=await fetch(base+'/api/v1/media?'+new URLSearchParams({personId:child.id,name:'test.jpg'}),{method:'POST',headers:{Cookie:cookie,Origin:base,'Content-Type':'application/octet-stream'},body:photo});assert.equal(upload.status,201);const media=await upload.json();
 assert.deepEqual(Buffer.from(await(await fetch(base+'/media/'+media.filename)).arrayBuffer()),photo);
 const range=await fetch(base+'/media/'+media.filename,{headers:{Range:'bytes=0-9'}});assert.equal(range.status,206);assert.equal((await range.arrayBuffer()).byteLength,10);
 const inbox=await fetch(base+'/api/v1/document-inbox?name=test.txt',{method:'POST',headers:{Cookie:cookie,Origin:base,'Content-Type':'application/octet-stream'},body:'Synthetic container test document.'});assert.equal(inbox.status,201);
 const audit=await(await fetch(base+'/api/v1/audit')).json();assert.ok(audit.items.some(a=>a.entityId===child.id&&a.actor.personId==='abraham-lincoln'));
 // Owner backup runs inside the backend and includes document uploads and originals.
 compose(['exec','-T','backend','node','scripts/backup.mjs','/tmp/container-backup']);
 const manifest=JSON.parse(compose(['exec','-T','backend','cat','/tmp/container-backup/manifest.json'],{capture:true}));assert.equal(manifest.integrity,'ok');
 compose(['restart','backend']);compose(['up','-d','--wait','--wait-timeout','120']);
 const saved=await(await fetch(base+'/api/v1/people/'+child.id)).json();assert.equal(saved.profession,'Container test');
 const afterRestart=await(await fetch(base+'/api/session',{headers:{Cookie:cookie}})).json();assert.equal(afterRestart.editor.personId,'abraham-lincoln');
 assert.equal((await fetch(base+'/api/v1/health')).status,200);
 console.log('Container verification passed: separate services, proxy, auth, version conflict, audit, uploads, byte ranges, backup and restart persistence.');
}finally{
 // This removes only the disposable test project's data volume.
 compose(['down','--volumes','--remove-orphans']);
}
