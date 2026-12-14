import {archiveConfig} from './archive-runtime.js';
export function createContributions({api,getState,esc,avatar,toast,onPortrait}){
 let editor=null,pending=null,nextBefore=null,entries=[],request=0;
 const $=s=>document.querySelector(s);
 function renderIdentity(){
  if(archiveConfig.demo){$('#editor-status').innerHTML='<span class="demo-label">Read-only example</span><a class="button small" href="https://github.com/ryantischer2/family-archive">Get the software</a>';return;}
  $('#editor-status').innerHTML=editor?`<span>Editing as <strong>${esc(editor.name)}</strong></span><button class="button small" id="my-portrait">My profile photo</button><button class="button small" id="switch-editor">Switch / sign out</button>`:'<button class="button small" id="choose-editor">Family member? Edit the archive</button>';
  $('#choose-editor')?.addEventListener('click',()=>ensureEditor());
  $('#my-portrait')?.addEventListener('click',()=>onPortrait(editor.personId));
  $('#switch-editor')?.addEventListener('click',async()=>{try{await api('/session',{method:'DELETE'});editor=null;renderIdentity();toast('Signed out. Public reading is still available.');}catch(e){toast(e.message);}});
 }
 async function init(){const result=await api('/session');editor=result.editor;renderIdentity();}
 function ensureEditor(){
  if(archiveConfig.demo){toast('This public example is read-only. Self-host Family Archive to add people, photos and documents.');return Promise.resolve(false);}
  if(editor)return Promise.resolve(true);
  if(pending)return pending;
  pending=new Promise(resolve=>{
   const dialog=$('#editor-dialog');
   $('#editor-dialog-body').innerHTML=`<form id="editor-form"><p>Pick your name from the tree and enter the family editing code. Your selected name and changes will appear in the public audit log.</p><label for="editor-search">Find your name</label><input id="editor-search" type="search" placeholder="Search the family tree" autocomplete="off"><label for="editor-person">Who are you?</label><select id="editor-person" required><option value="">Choose your name…</option></select><label for="editor-code">Family editing code</label><input id="editor-code" type="password" autocomplete="current-password" required><p class="form-note">The family code permits editing. Your name is self-selected; it is not independently verified. This browser remembers your choice for 30 days. Use Switch / sign out on a shared device.</p><p class="form-error" id="editor-error" role="alert"></p><div class="form-footer"><button class="button" type="button" id="cancel-editor">Keep browsing</button><button class="button primary" type="submit">Continue as family member</button></div></form>`;
   let chosen='';const fill=()=>{const q=$('#editor-search').value.toLowerCase();$('#editor-person').innerHTML='<option value="">Choose your name…</option>'+getState().people.filter(p=>p.name.toLowerCase().includes(q)||p.id===chosen).sort((a,b)=>a.name.localeCompare(b.name)).map(p=>`<option value="${esc(p.id)}" ${p.id===chosen?'selected':''}>${esc(p.name)}${p.birth?' · '+esc(p.birth.match(/\d{4}/)?.[0]||''):''}</option>`).join('');};fill();
   $('#editor-search').addEventListener('input',fill);$('#editor-person').addEventListener('change',e=>chosen=e.target.value);
   const finish=value=>{dialog.close();pending=null;resolve(value);};
   dialog.oncancel=e=>{e.preventDefault();finish(false);};$('#cancel-editor').onclick=()=>finish(false);
   $('#editor-form').onsubmit=async e=>{e.preventDefault();const button=e.target.querySelector('[type=submit]');button.disabled=true;try{const result=await api('/session',{method:'POST',body:JSON.stringify({personId:$('#editor-person').value,code:$('#editor-code').value})});editor=result.editor;renderIdentity();finish(true);}catch(e){$('#editor-error').textContent=e.message;}finally{button.disabled=false;}};
   dialog.showModal();
  });return pending;
 }
 const labels={coverMediaId:'Profile photo',personIds:'People',sourceIds:'Sources',mediaIds:'Photos and records',fromId:'From',toId:'To',bio:'Story',socialLinks:'Public social profiles',role:'Family note',profession:'Profession',marriageDate:'Wedding date',marriageNote:'Wedding date evidence',originalName:'Original filename',transcription:'Document transcription',summary:'Findings summary',processingNotes:'Processing notes',processedAt:'Review completed',processingStartedAt:'Review started',sha256:'Original file checksum',uploadedBy:'Uploaded by'};
 const value=(v,field)=>{if(v===null||v==='')return 'Not set';const records=field==='coverMediaId'||field==='mediaIds'?getState().media:field==='sourceIds'?getState().sources:['personIds','fromId','toId','personId'].includes(field)?getState().people:null;const show=x=>{const record=records?.find(r=>r.id===x);return record?.name||record?.title||x;};return Array.isArray(v)?v.map(x=>typeof x==='object'?JSON.stringify(x,null,2):show(x)).join('\n'):records?show(v):typeof v==='string'?v:JSON.stringify(v,null,2);};
 async function renderAudit(more=false){
  const serial=++request;
  if(!more){entries=[];nextBefore=null;$('#audit-list').innerHTML='<p>Loading the family change history…</p>';}
  try{
   const query=new URLSearchParams({limit:'30',q:$('#audit-search').value});if(more&&nextBefore)query.set('before',nextBefore);
   const result=await api('/audit?'+query);if(serial!==request)return;
   entries.push(...result.items);nextBefore=result.nextBefore;
   $('#audit-since').textContent='Changes are recorded from '+new Date(result.startedAt).toLocaleString()+'. Earlier research remains in profile sources and notes; it has not been retroactively attributed.';
   $('#audit-list').innerHTML=entries.map(e=>`<article class="audit-entry"><div class="audit-meta"><time datetime="${esc(e.at)}">${esc(new Date(e.at).toLocaleString())}</time><span>#${e.sequence} · ${esc(e.actor.type==='family'?'Family code · self-selected name':e.actor.type==='automation'?'API / research assistant':'System')}</span></div><h2>${e.kind==='people'?`<button class="audit-person" data-person="${esc(e.entityId)}">${esc(e.label)}</button>`:esc(e.label)}</h2><p><strong>${esc(e.actor.name)}</strong> ${esc(e.action==='started'?'started the change history':e.action+' '+e.kind.replace('people','a person').replace('media','a memory').replace('documentInbox','a document'))}${e.changes.length?' · '+e.changes.length+' changed '+(e.changes.length===1?'field':'fields'):''}</p>${e.changes.length?`<details><summary>See what changed</summary>${e.changes.map(c=>`<section class="audit-change"><h3>${esc(labels[c.field]||c.field.replace(/([A-Z])/g,' $1'))}</h3><div class="audit-values"><div><span>Before</span><pre>${esc(value(c.before,c.field))}</pre></div><div><span>After</span><pre>${esc(value(c.after,c.field))}</pre></div></div></section>`).join('')}</details>`:''}</article>`).join('')||'<p>No changes match that search.</p>';
   $('#audit-more').classList.toggle('hidden',!nextBefore);
  }catch(e){if(serial===request)$('#audit-list').textContent=e.message;}
 }
 let timer;$('#audit-search').addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(()=>renderAudit(),250);});$('#audit-more').addEventListener('click',()=>renderAudit(true));
 return {init,ensureEditor,renderAudit,clearEditor:()=>{editor=null;renderIdentity();}};
}
