const monthNames=['January','February','March','April','May','June','July','August','September','October','November','December'];
const months=Object.fromEntries(monthNames.flatMap((m,i)=>[[m.toLowerCase(),i+1],[m.slice(0,3).toLowerCase(),i+1]]));
months.sept=9;
const monthWord='(?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)';
const valid=(year,month,day)=>{const d=new Date(Date.UTC(year,month-1,day));return year>=100&&d.getUTCFullYear()===year&&d.getUTCMonth()===month-1&&d.getUTCDate()===day;};
export {monthNames};
export function annualDate(raw){
 const text=String(raw||'').trim();if(!text)return {reason:'Not recorded'};
 if(/^(?:about|circa|c\.|before|after|between|by\b)|\?|\b(?:uncertain|unclear|disputed|tentative|possibly|overwritten|cropped|clipped|conflicting|conflicts)\b|alternate date|[;/]\s*\d{1,2}\s+(?:on|in)\b/i.test(text))return {reason:'Uncertain or conflicting date',raw:text};
 const candidates=[];let invalid=false;
 const add=(year,month,day)=>{const suppliedYear=year;year=Number(year||2000);month=Number(month);day=Number(day);if(!valid(year,month,day)){invalid=true;return;}candidates.push({month,day,year:suppliedYear?year:null});};
 for(const m of text.matchAll(/\b(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)/g))add(m[1],m[2],m[3]);
 for(const m of text.matchAll(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})(?!\d)/g))add(m[3],m[1],m[2]);
 for(const m of text.matchAll(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s*(${monthWord})\\.?\\s*,?\\s*(\\d{4})?\\b`,'gi')))add(m[3],months[m[2].toLowerCase()],m[1]);
 for(const m of text.matchAll(new RegExp(`\\b(${monthWord})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?!\\d)(?:,?\\s+(\\d{4}))?\\b`,'gi')))add(m[3],months[m[1].toLowerCase()],m[2]);
 if(invalid)return {reason:'Date needs checking',raw:text};
 if(!candidates.length)return {reason:'Month and day not recorded',raw:text};
 const keys=new Set(candidates.map(d=>d.month+'-'+d.day));
 if(keys.size>1||/\b(?:or|versus|vs\.)\s*\d{1,2}(?!\d)/i.test(text))return {reason:'More than one calendar day reported',raw:text};
 const years=[...new Set(candidates.map(d=>d.year).filter(Boolean))];
 return {...candidates[0],year:years.length===1?years[0]:null,yearVaries:years.length>1,raw:text};
}
export function nextOccurrence(month,day,today=new Date()){
 const start=Date.UTC(today.getFullYear(),today.getMonth(),today.getDate());
 for(let year=today.getFullYear();year<=today.getFullYear()+8;year++){
  if(!valid(year,month,day))continue;
  const date=Date.UTC(year,month-1,day);if(date>=start)return {date:new Date(date).toISOString().slice(0,10),days:Math.round((date-start)/86400000)};
 }
}
function profileDate(p,field){
 const raw=p[field]||'',parsed=annualDate(raw);
 if(parsed.month||!['Not recorded','Month and day not recorded'].includes(parsed.reason))return {...parsed,origin:'Profile date'};
 // Only an explicit opening statement about this person is eligible; do not scan relatives' dates.
 const word=field==='birth'?'Born':'Died';
 const opening=new RegExp(`^(?:\\d{4}\\s*[–-]\\s*\\d{4}\\s+)?${word}\\s+([^.;\\n]+)`,'i').exec(p.bio||'');
 if(opening){const date=annualDate(opening[1]);if(date.month)return {...date,origin:'Opening profile story'};}
 return {...parsed,origin:'Profile date'};
}
export function relationshipWeddingDate(r){
 if(Object.hasOwn(r,'marriageDate'))return {...annualDate(r.marriageDate),origin:'Wedding date field'};
 const match=/\b(?:married|marriage)\s*(?:date\s*)?(?:on\s*)?[:–-]?\s*((?:\d{1,2}\s*[A-Za-z]+\s*\d{4}|[A-Za-z]+\s+\d{1,2}(?:st|nd|rd|th)?[,]?\s+\d{4}|\d{4}-\d{2}-\d{2}))\b/i.exec(r.note||'');
 if(match){if(/\b(?:conflict|conflicts|conflicting|versus|unclear|uncertain|appears)\b/i.test(r.note))return {reason:'Wedding date needs review',raw:r.note,origin:'Relationship notes'};return {...annualDate(match[1]),origin:'Relationship notes',note:r.note};}
 return {reason:'Wedding date not recorded',origin:'Relationship notes',raw:''};
}
export function buildFamilyDates(state,today=new Date()){
 const events=[],review=[],missingWeddings=[];
 const add=(item,date)=>{if(date.month){events.push({...item,...date,...nextOccurrence(date.month,date.day,today)});}else if(date.raw)review.push({...item,...date});};
 for(const p of state.people){
  add({id:'birth-'+p.id,type:'birthday',title:p.name,personIds:[p.id],label:p.death?'Birthday remembrance':'Birthday'},profileDate(p,'birth'));
  add({id:'death-'+p.id,type:'death',title:p.name,personIds:[p.id],label:'Death anniversary'},profileDate(p,'death'));
 }
 for(const r of state.relationships.filter(r=>r.type==='partner')){
  const people=[r.fromId,r.toId].map(id=>state.people.find(p=>p.id===id));if(people.some(p=>!p))continue;
  const date=relationshipWeddingDate(r),item={id:'wedding-'+r.id,relationshipId:r.id,type:'wedding',title:people.map(p=>p.name).join(' & '),personIds:people.map(p=>p.id),label:'Wedding anniversary',evidence:r.marriageNote||date.note||r.note||''};
  if(!date.raw)missingWeddings.push({...item,reason:date.reason});else add(item,date);
 }
 events.sort((a,b)=>a.date.localeCompare(b.date)||a.title.localeCompare(b.title));
 review.sort((a,b)=>a.title.localeCompare(b.title));
 return {events,review,missingWeddings};
}
