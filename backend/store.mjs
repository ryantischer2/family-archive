import {DatabaseSync} from 'node:sqlite';

// Record persistence stays behind this module. Authentication and the audit ledger
// currently share this SQLite connection so a record and its audit entry commit together.
export function openRecordStore(filename,onWrite=()=>{}){
 const db=new DatabaseSync(filename);
 db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; CREATE TABLE IF NOT EXISTS records (kind TEXT NOT NULL,id TEXT NOT NULL,data TEXT NOT NULL,PRIMARY KEY(kind,id));');
 const read=db.prepare('SELECT data FROM records WHERE kind=? AND id=?');
 const scan=db.prepare('SELECT data FROM records WHERE kind=?');
 const save=db.prepare('INSERT INTO records VALUES(?,?,?) ON CONFLICT(kind,id) DO UPDATE SET data=excluded.data');
 const get=(kind,id)=>{const row=read.get(kind,id);return row?JSON.parse(row.data):null;};
 const all=kind=>scan.all(kind).map(row=>JSON.parse(row.data));
 function put(kind,item){
  const old=get(kind,item.id);db.exec('SAVEPOINT family_record');
  try{save.run(kind,item.id,JSON.stringify(item));onWrite(kind,item,old);db.exec('RELEASE family_record');}
  catch(error){db.exec('ROLLBACK TO family_record');db.exec('RELEASE family_record');throw error;}
 }
 function transaction(action){db.exec('BEGIN');try{const value=action();db.exec('COMMIT');return value;}catch(error){db.exec('ROLLBACK');throw error;}}
 return {db,get,all,put,transaction};
}
