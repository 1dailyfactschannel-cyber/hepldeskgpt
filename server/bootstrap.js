import {mkdirSync} from 'node:fs';
import {localDb} from './local-db.js';
import {Repository} from './database.js';
import {initializeEmpty,memberEmail} from './members.js';
import {issueInvitation} from './auth.js';
import {field,nowISO} from '../core/domain.js';
const email=memberEmail(process.argv[2]),name=field(process.argv[3],'Имя',160);
const workspace=process.env.HELPDESK_WORKSPACE_ID||'helpdesk-production';
const publicOrigin=process.env.HELPDESK_PUBLIC_ORIGIN||'https://localhost:8443';
const origin=new URL(publicOrigin);
if(origin.protocol!=='https:')throw Error('Для рабочей среды требуется HTTPS');
mkdirSync('data',{recursive:true});const db=localDb(process.env.HELPDESK_DB_PATH||'data/production.sqlite');
try{
 const repo=new Repository(db,workspace);
 await initializeEmpty(repo);
 if(await repo.one("SELECT id FROM members WHERE workspace=? AND profile='admin' LIMIT 1"))throw Error('Администратор уже создан. Используйте управление пользователями.');
 const at=nowISO(),created=await repo.run("INSERT INTO members(workspace,email,name,profile,active,demo,created,updated) VALUES(?,?,?,'admin',1,0,?,?)",email,name,at,at);
 const invite=await issueInvitation(repo,created.meta.last_row_id,null);
 console.log('Одноразовая ссылка активации (24 часа). Передайте только администратору:');
 console.log(origin.origin+'/activate#'+invite.token);
}finally{db.close();}
