import {DatabaseSync,backup} from 'node:sqlite';
import {cpSync,existsSync,mkdirSync,readdirSync,readFileSync,writeFileSync,statSync} from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const source=path.resolve(process.env.DATA_DIR||path.join(root,'data'));
const target=process.argv[2]&&path.resolve(process.argv[2]);
if(!target||target===source||target.startsWith(source+path.sep)||target===root||target.startsWith(root+path.sep))throw Error('Choose a new backup directory outside the project and its data directory.');
if(existsSync(target))throw Error('Backup destination already exists; refusing to replace it.');
if(!existsSync(path.join(source,'archive.sqlite')))throw Error('No archive database found. Set DATA_DIR to your running archive data directory.');
mkdirSync(path.join(target,'data'),{recursive:true,mode:0o700});
const db=new DatabaseSync(path.join(source,'archive.sqlite'),{readOnly:true});
try{await backup(db,path.join(target,'data/archive.sqlite'));}finally{db.close();}
// Uploaded originals are immutable. Snapshot the DB first, then copy the files it references.
for(const entry of readdirSync(source,{withFileTypes:true})){
 if(entry.name==='backups'||entry.name.startsWith('archive.sqlite')||entry.name.endsWith('.upload'))continue;
 cpSync(path.join(source,entry.name),path.join(target,'data',entry.name),{recursive:true});
}
const copy=new DatabaseSync(path.join(target,'data/archive.sqlite'),{readOnly:true});
const integrity=copy.prepare('PRAGMA integrity_check').get();
if(Object.values(integrity)[0]!=='ok')throw Error('Backup database failed integrity check.');
const counts=copy.prepare('SELECT kind,COUNT(*) AS count FROM records GROUP BY kind ORDER BY kind').all();
for(const kind of ['media','documents','documentInbox'])for(const row of copy.prepare('SELECT data FROM records WHERE kind=?').all(kind)){
 const item=JSON.parse(row.data);if(item.filename&&!existsSync(path.join(target,'data',kind==='documentInbox'?'documents':kind,item.filename)))throw Error('Missing original: '+kind+'/'+item.filename);
}
copy.close();
const files=[];
function walk(dir){for(const entry of readdirSync(dir,{withFileTypes:true})){const file=path.join(dir,entry.name);if(entry.isSymbolicLink())throw Error('Unexpected symlink in backup.');if(entry.isDirectory())walk(file);else files.push({path:path.relative(target,file).split(path.sep).join('/'),bytes:statSync(file).size,sha256:createHash('sha256').update(readFileSync(file)).digest('hex')});}}
walk(path.join(target,'data'));
writeFileSync(path.join(target,'manifest.json'),JSON.stringify({createdAt:new Date().toISOString(),softwareVersion:JSON.parse(readFileSync(path.join(root,'package.json'),'utf8')).version,integrity:'ok',counts,files},null,2),{mode:0o600});
console.log(JSON.stringify({backup:target,integrity:'ok',counts,files:files.length,bytes:files.reduce((n,f)=>n+f.bytes,0)},null,2));
