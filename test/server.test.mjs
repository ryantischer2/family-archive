import test from 'node:test';import assert from 'node:assert/strict';
import {spawn}from'node:child_process';import {mkdtempSync,rmSync,readFileSync}from'node:fs';import {tmpdir}from'node:os';import path from'node:path';import net from'node:net';import{once}from'node:events';import{DatabaseSync}from'node:sqlite';
const seed=JSON.parse(readFileSync(new URL('../examples/lincoln/seed.json',import.meta.url)));
const root=path.dirname(path.dirname(new URL(import.meta.url).pathname));
const delay=ms=>new Promise(r=>setTimeout(r,ms));
test('self-hosted archive protects writes, detects conflicts, audits and backs up original bytes',async()=>{
 const dir=mkdtempSync(path.join(tmpdir(),'family-archive-test-')),out=dir+'-backup';
 const listener=net.createServer();listener.listen(0,'127.0.0.1');await once(listener,'listening');const port=listener.address().port;await new Promise(r=>listener.close(r));
 const env={...process.env,DATA_DIR:dir,PORT:String(port),HOST:'127.0.0.1',FAMILY_EDIT_CODE:'test-family-code',FAMILY_API_TOKEN:'test-owner-token'};
 const proc=spawn(process.execPath,['server.mjs'],{cwd:root,env,stdio:['ignore','pipe','pipe']});let log='';proc.stdout.on('data',x=>log+=x);proc.stderr.on('data',x=>log+=x);
 const base='http://127.0.0.1:'+port;
 const call=(route,method='GET',body,auth=true)=>fetch(base+route,{method,headers:{...(auth?{Authorization:'Bearer test-owner-token'}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});
 try{
  let ready=false;for(let i=0;i<100;i++){try{ready=(await fetch(base+'/api/health')).ok;}catch{}if(ready)break;if(proc.exitCode!==null)throw Error(log);await delay(30);}assert.ok(ready,log);
  const state=await(await call('/api/state')).json();assert.equal(state.people.length,seed.people.length);assert.equal(state.media.length,seed.media.length);
  assert.equal((await call('/archive-config.json')).status,200);
  assert.equal((await call('/api/v1/people','POST',{name:'Test child'},false)).status,401);
  assert.equal((await call('/api/session','POST',{code:'wrong',personId:'abraham-lincoln'},false)).status,401);
  const login=await call('/api/session','POST',{code:'test-family-code',personId:'abraham-lincoln'},false);assert.equal(login.status,200);assert.match(login.headers.get('set-cookie'),/HttpOnly/);
  const childResponse=await call('/api/v1/people','POST',{name:'Test child',profession:'Student',relation:{type:'parent',existingId:'abraham-lincoln',direction:'toNew'}});assert.equal(childResponse.status,201,await childResponse.clone().text());const created=await childResponse.json(),child=created.person||created;
  const old=await(await call('/api/v1/people/'+child.id)).json();
  const update=await call('/api/v1/people/'+child.id,'PATCH',{version:old.version,profession:'Teacher'});assert.equal(update.status,200);
  assert.equal((await call('/api/v1/people/'+child.id,'PATCH',{version:old.version,profession:'Stale'})).status,409);
  assert.equal((await call('/api/v1/people/'+child.id,'PATCH',{profession:'Missing version'})).status,428);
  const expanded=await call('/api/v1/people/robert-bud-beckwith/tree?depth=20');assert.equal(expanded.status,200);assert.ok((await expanded.json()).people.some(p=>p.id==='samuel-lincoln'));
  assert.equal((await call('/api/v1/people/abraham-lincoln/tree?depth=21')).status,400);
  const audit=await(await call('/api/v1/audit')).json();assert.ok(audit.items.some(a=>a.entityId===child.id&&a.actor.type==='automation'));
  const bytes=readFileSync(path.join(root,'examples/lincoln/media/abraham-lincoln.jpg'));
  const upload=await fetch(base+'/api/v1/media?'+new URLSearchParams({personId:child.id,name:'test-portrait.jpg',title:'Test photograph'}),{method:'POST',headers:{Authorization:'Bearer test-owner-token','Content-Type':'application/octet-stream'},body:bytes});assert.equal(upload.status,201,await upload.clone().text());const media=await upload.json();
  assert.deepEqual(Buffer.from(await(await fetch(base+'/media/'+media.filename)).arrayBuffer()),bytes);
  const inbox=await fetch(base+'/api/v1/document-inbox?name=review.txt',{method:'POST',headers:{Authorization:'Bearer test-owner-token','Content-Type':'application/octet-stream'},body:'A synthetic document for review.'});assert.equal(inbox.status,201,await inbox.clone().text());
  assert.equal((await fetch(base+'/api/v1/people/'+child.id,{method:'PATCH',headers:{Origin:'https://other.invalid',Authorization:'Bearer test-owner-token','Content-Type':'application/json'},body:JSON.stringify({version:2,name:'Cross site'})})).status,403);
  const backup=spawn(process.execPath,['scripts/backup.mjs',out],{cwd:root,env,stdio:['ignore','pipe','pipe']});let errors='';backup.stderr.on('data',x=>errors+=x);const [code]=await once(backup,'exit');assert.equal(code,0,errors);
  const snapshot=new DatabaseSync(path.join(out,'data/archive.sqlite'),{readOnly:true});assert.equal(snapshot.prepare("SELECT count(*) AS n FROM records WHERE kind='people'").get().n,seed.people.length+1);snapshot.close();
  const manifest=JSON.parse(readFileSync(path.join(out,'manifest.json')));assert.equal(manifest.integrity,'ok');assert.ok(manifest.files.some(f=>f.path==='data/media/'+media.filename));
 }finally{proc.kill();await once(proc,'exit').catch(()=>{});rmSync(dir,{recursive:true,force:true});rmSync(out,{recursive:true,force:true});}
});
