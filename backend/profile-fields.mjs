export function normalizeProfession(value=''){
 if(typeof value!=='string'||value.length>300)throw Object.assign(new Error('Profession must be text of up to 300 characters.'),{status:400});
 return value.trim();
}
export function marriageFields(input){
 const fields={};
 for(const [key,max]of [['marriageDate',200],['marriageNote',2000]]){
  const value=input[key]??'';
  if(typeof value!=='string'||value.length>max)throw Object.assign(new Error(`${key==='marriageDate'?'Wedding date':'Wedding date notes'} must be text of up to ${max} characters.`),{status:400});
  if(input.type!=='partner'&&value.trim())throw Object.assign(new Error('Wedding dates belong to partner connections.'),{status:400});
  if(input.type==='partner')fields[key]=value.trim();
 }
 return fields;
}
export function normalizeSocialLinks(value){
 const fail=message=>{throw Object.assign(new Error(message),{status:400});};
 if(!Array.isArray(value)||value.length>10)fail('Add up to 10 public social profile links.');
 const seen=new Set();
 return value.map(link=>{
  if(!link||typeof link!=='object'||Array.isArray(link)||Object.keys(link).some(k=>!['label','url'].includes(k)))fail('Each social link needs a site label and URL.');
  if(typeof link.label!=='string'||!link.label.trim()||link.label.length>80)fail('Give each social link a label of up to 80 characters.');
  if(typeof link.url!=='string'||link.url.length>2048)fail('Enter a valid public profile URL.');
  let url;try{url=new URL(link.url.trim());}catch{fail('Enter the full public profile URL, starting with https://.');}
  if(url.protocol!=='https:'||!url.hostname.includes('.')||url.username||url.password)fail('Use an HTTPS public profile URL without a username or password in the address.');
  if(seen.has(url.href))fail('That social profile link is already listed.');
  seen.add(url.href);return {label:link.label.trim(),url:url.href};
 });
}
