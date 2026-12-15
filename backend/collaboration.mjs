import {AsyncLocalStorage} from 'node:async_hooks';
import {randomBytes,createHash,timingSafeEqual} from 'node:crypto';
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import path from 'node:path';

export const requestContext=new AsyncLocalStorage();
const hash=value=>createHash('sha256').update(String(value||'')).digest();
const equal=(a,b)=>timingSafeEqual(hash(a),hash(b));
export function createCollaboration({db,dataDir,get,all,json,body,error}){
 const accessPath=path.join(dataDir,'family-access.json');
 if(!existsSync(accessPath))writeFileSync(accessPath,JSON.stringify({familyCode:process.env.FAMILY_EDIT_CODE||randomBytes(12).toString('base64url'),apiToken:process.env.FAMILY_API_TOKEN||randomBytes(32).toString('base64url')},null,2),{mode:0o600,flag:'wx'});
 const access=JSON.parse(readFileSync(accessPath,'utf8'));
 db.exec(`CREATE TABLE IF NOT EXISTS edit_sessions(token_hash TEXT PRIMARY KEY,person_id TEXT NOT NULL,expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS audit_log(sequence INTEGER PRIMARY KEY AUTOINCREMENT,data TEXT NOT NULL);
 CREATE TRIGGER IF NOT EXISTS audit_no_update BEFORE UPDATE ON audit_log BEGIN SELECT RAISE(ABORT,'Audit entries cannot be changed'); END;
 CREATE TRIGGER IF NOT EXISTS audit_no_delete BEFORE DELETE ON audit_log BEGIN SELECT RAISE(ABORT,'Audit entries cannot be deleted'); END;`);
 const append=entry=>db.prepare('INSERT INTO audit_log(data) VALUES(?)').run(JSON.stringify({at:new Date().toISOString(),...entry}));
 if(!db.prepare('SELECT 1 FROM audit_log LIMIT 1').get())append({action:'started',kind:'archive',entityId:'archive',label:'Audit logging enabled',actor:{name:'Archive system',type:'system'},changes:[]});
 function actor(req){
  if(process.env.NODE_ENV==='test'&&process.env.ARCHIVE_TEST_ALLOW_WRITES==='1')return {name:'Test automation',type:'automation'};
  const bearer=req.headers.authorization?.replace(/^Bearer /,'');
  if(bearer&&equal(bearer,access.apiToken))return {name:'Archive research assistant / API',type:'automation'};
  const token=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('family_session='))?.slice(15);
  if(!token)return null;
  const session=db.prepare('SELECT person_id,expires FROM edit_sessions WHERE token_hash=?').get(hash(token).toString('hex'));
  if(!session||session.expires<Date.now())return null;
  const person=get('people',session.person_id);return person?{personId:person.id,name:person.name,type:'family',identity:'Self-selected with family code'}:null;
 }
 const attempts=new Map();
 async function handle(req,res,url){
  if(url.pathname==='/api/session'){
   if(req.method==='GET'){json(res,200,{editor:actor(req)});return true;}
   if(req.method==='DELETE'){
    const token=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('family_session='))?.slice(15);
    if(token)db.prepare('DELETE FROM edit_sessions WHERE token_hash=?').run(hash(token).toString('hex'));
    res.setHeader('Set-Cookie','family_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');json(res,200,{editor:null});return true;
   }
   if(req.method!=='POST')throw error('Method not allowed.',405);
   const key=req.socket.remoteAddress||'unknown',now=Date.now();
   for(const [k,v]of attempts)if(v.until<now)attempts.delete(k);
   const entry=attempts.get(key)||{count:0,until:now+10*60*1000};
   if(entry.count>=10)throw error('Too many code attempts. Try again in ten minutes.',429);
   const input=await body(req);
   if(typeof input.code!=='string'||!equal(input.code,access.familyCode)){entry.count++;attempts.set(key,entry);throw error('That family code did not match.',401);}
   const person=typeof input.personId==='string'&&get('people',input.personId);if(!person)throw error('Choose your name from the family tree.');
   attempts.delete(key);const token=randomBytes(32).toString('base64url');
   db.prepare('DELETE FROM edit_sessions WHERE expires<?').run(now);
   db.prepare('INSERT INTO edit_sessions VALUES(?,?,?)').run(hash(token).toString('hex'),person.id,now+30*86400000);
   const secure=req.socket.encrypted||req.headers['x-forwarded-proto']==='https';
   res.setHeader('Set-Cookie',`family_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000${secure?'; Secure':''}`);
   json(res,200,{editor:{personId:person.id,name:person.name,type:'family',identity:'Self-selected with family code'}});return true;
  }
  if(['/api/audit','/api/v1/audit'].includes(url.pathname)&&req.method==='GET'){
   const limit=Math.min(100,Math.max(1,Number(url.searchParams.get('limit'))||30));
   const before=Number(url.searchParams.get('before'))||Number.MAX_SAFE_INTEGER;
   const q=(url.searchParams.get('q')||'').toLowerCase().slice(0,200),personId=url.searchParams.get('personId');
   const entries=db.prepare('SELECT sequence,data FROM audit_log WHERE sequence<? ORDER BY sequence DESC').all(before).map(r=>({sequence:r.sequence,...JSON.parse(r.data)})).filter(r=>(!q||JSON.stringify(r).toLowerCase().includes(q))&&(!personId||r.actor.personId===personId||r.entityId===personId));
   json(res,200,{items:entries.slice(0,limit),nextBefore:entries.length>limit?entries[limit-1].sequence:null,startedAt:JSON.parse(db.prepare('SELECT data FROM audit_log ORDER BY sequence LIMIT 1').get().data).at});return true;
  }
  return false;
 }
 function authorize(req){const editor=actor(req);if(!editor)throw error('Pick who you are and enter the family code before making changes.',401);requestContext.getStore().actor=editor;}
 function record(kind,item,old){
  const editor=requestContext.getStore()?.actor;
  if(!editor||!['people','relationships','sources','media','journeys','military','documents','documentInbox','researchLeads','researchRuns'].includes(kind))return;
  const changes=[...new Set([...Object.keys(old||{}),...Object.keys(item)])].filter(k=>!['id','version','updatedAt','createdAt'].includes(k)&&JSON.stringify(old?.[k])!==JSON.stringify(item[k])).map(field=>({field,before:old?.[field]??null,after:item[field]??null}));
  if(!changes.length)return;
  const label=item.name||item.title||item.question||(kind==='relationships'?`${get('people',item.fromId)?.name||item.fromId} · ${item.type} · ${get('people',item.toId)?.name||item.toId}`:item.personId?get('people',item.personId)?.name:item.id)||item.id;
  append({action:old?'updated':'created',kind,entityId:item.id,label,actor:editor,changes});
 }
 return {handle,authorize,record};
}
