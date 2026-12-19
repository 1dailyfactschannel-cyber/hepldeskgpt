import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
export function localDb(path=':memory:'){
 const db=new DatabaseSync(path);db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL');
 db.exec('CREATE TABLE IF NOT EXISTS local_migrations(name TEXT PRIMARY KEY)');
 const directory=new URL('../drizzle/',import.meta.url);
 for(const name of readdirSync(directory).filter(x=>x.endsWith('.sql')).sort()){
   if(db.prepare('SELECT name FROM local_migrations WHERE name=?').get(name))continue;
   if(name.startsWith('0000')&&db.prepare("SELECT name FROM sqlite_master WHERE name='workspaces'").get()){db.prepare('INSERT INTO local_migrations VALUES(?)').run(name);continue;}
   db.exec('BEGIN');try{db.exec(readFileSync(new URL(name,directory),'utf8'));db.prepare('INSERT INTO local_migrations VALUES(?)').run(name);db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}
 }
 const bind=(sql,args)=>{ // SQLite node adapter binds numbered placeholders by name.
   const st=db.prepare(sql);if(/\?\d/.test(sql)){const named={};for(let i=0;i<args.length;i++)named['?'+(i+1)]=args[i];return {st,args:[named]};}return {st,args};
 };
 const execute=(sql,args)=>{const x=bind(sql,args),r=x.st.run(...x.args);return {meta:{changes:Number(r.changes),last_row_id:Number(r.lastInsertRowid)}};};
 const statement=(sql,args)=>({async all(){const x=bind(sql,args);return {results:x.st.all(...x.args)};},async first(){const x=bind(sql,args);return x.st.get(...x.args)||null;},async run(){return execute(sql,args);},runSync(){return execute(sql,args);}});
 // All statements in a local transaction run in one event-loop turn, never await mid-batch.
 return {prepare:sql=>({bind:(...args)=>statement(sql,args)}),async batch(ops){db.exec('BEGIN IMMEDIATE');try{const results=ops.map(op=>op.runSync());db.exec('COMMIT');return results;}catch(e){db.exec('ROLLBACK');throw e;}},close:()=>db.close()};

}
