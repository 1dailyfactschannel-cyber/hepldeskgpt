import {fail,field,nowISO} from '../core/domain.js';
import {PROFILES,makeActor,requirePermission} from '../core/access.js';

export const memberEmail=value=>{
 const email=field(value,'Email',254).toLowerCase();
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))fail('Некорректный email');
 return email;
};
export function accessAuditOp(actor,action,target,details,at=nowISO()){
 return ['INSERT INTO access_audit(workspace,actor_id,action,target_id,details,created) VALUES(?,?,?,?,?,?)',actor,action,target,String(details||''),at];
}
export async function initializeEmpty(repo){
 // Only the configured self-hosted workspace is initialized by bootstrap.
 const ops=[['INSERT OR IGNORE INTO workspaces(id,seeded) VALUES(?,1)']];
 for(const p of [['Критический',15,240,60],['Высокий',60,480,120],['Средний',240,1440,480],['Низкий',480,4320,1440]])ops.push(['INSERT OR IGNORE INTO policies(workspace,priority,response_minutes,resolution_minutes,ola_minutes) VALUES(?,?,?,?,?)',...p]);
 await repo.batch(ops);
}
const DEMO_MEMBERS=[
 ['admin@demo.invalid','Иван Петров','admin','Сервисная служба',['Первая линия','Инженеры']],
 ['manager@demo.invalid','Анна Смирнова','manager','Сервисная служба',['Инженеры']],
 ['agent@demo.invalid','Дмитрий Соколов','agent','Сервисная служба',['Первая линия']],
 ['approver@demo.invalid','Мария Кузнецова','approver','Сервисная служба',[]],
 ['vector@demo.invalid','Александр Волков','client_admin','ООО «Вектор»',[]],
 ['vector2@demo.invalid','Елена Лебедева','client','ООО «Вектор»',[]],
 ['alpha@demo.invalid','Ольга Орлова','client','ООО «Альфа»',[]]
];
export async function prepareDemoMembers(repo){
 if(await repo.one("SELECT id FROM members WHERE workspace=? AND email='admin@demo.invalid'"))return;
 const at=nowISO(),ops=[];
 for(const [email,name,profile,org,teams] of DEMO_MEMBERS){
  ops.push(['INSERT OR IGNORE INTO members(workspace,email,name,profile,organization_id,demo,created,updated) SELECT ?1,?2,?3,?4,o.id,1,?5,?5 FROM organizations o WHERE o.workspace=?1 AND o.name=?6',email,name,profile,at,org]);
  for(const team of teams)ops.push(['INSERT OR IGNORE INTO member_teams(workspace,member_id,team_id) SELECT ?1,m.id,t.id FROM members m JOIN teams t ON t.workspace=m.workspace WHERE m.workspace=?1 AND m.email=?2 AND t.name=?3',email,team]);
 }
 // Demo legacy data only. Production never maps identity from names.
 ops.push([
  "UPDATE tickets SET organization_id=(SELECT o.id FROM organizations o WHERE o.workspace=tickets.workspace AND o.name=tickets.org),requester_id=(SELECT m.id FROM members m WHERE m.workspace=tickets.workspace AND m.name=tickets.requester AND m.organization_id=(SELECT o.id FROM organizations o WHERE o.workspace=tickets.workspace AND o.name=tickets.org) LIMIT 1),assignee_id=(SELECT m.id FROM members m WHERE m.workspace=tickets.workspace AND m.name=tickets.assignee AND m.profile IN ('admin','manager','agent') LIMIT 1),team_id=(SELECT t.id FROM teams t WHERE t.workspace=tickets.workspace AND t.name=tickets.team) WHERE workspace=?", 
 ]);
 await repo.batch(ops);
}
export async function findMember(repo,id){
 return repo.one('SELECT m.*,o.name AS org FROM members m LEFT JOIN organizations o ON o.id=m.organization_id AND o.workspace=m.workspace WHERE m.workspace=? AND m.id=?',id);
}
export async function memberActor(repo,member,demo){
 const teams=await repo.all('SELECT team_id FROM member_teams WHERE workspace=? AND member_id=?',member.id);
 const a=await repo.all("SELECT ticket_id FROM approvals WHERE workspace=? AND approver_id=?",member.id);
 return makeActor(member,teams,a.map(x=>x.ticket_id),demo);
}
export async function demoActor(repo,req){
 await repo.initialize();await prepareDemoMembers(repo);
 const portal=req.headers.get('x-helpdesk-portal')==='customer'?'customer':'service';
 const choices=portal==='customer'?['client_admin','client']:['admin','manager','agent','approver'];
 const selected=req.headers.get('x-helpdesk-demo-profile')||choices[0];
 const profile=choices.includes(selected)?selected:choices[0];
 const selectedEmail=DEMO_MEMBERS.find(x=>x[2]===profile)?.[0];
 const member=await repo.one('SELECT m.*,o.name AS org FROM members m LEFT JOIN organizations o ON o.id=m.organization_id AND o.workspace=m.workspace WHERE m.workspace=? AND m.email=? AND m.demo=1',selectedEmail);
 if(!member)fail('Демо-профиль недоступен',403);
 return memberActor(repo,member,true);
}
export async function listMembers(repo){
 const rows=await repo.all("SELECT m.id,m.email,m.name,m.profile,m.organization_id,m.active,m.demo,m.created,m.updated,CASE WHEN m.password_hash IS NOT NULL OR m.demo=1 THEN 1 ELSE 0 END AS activated,o.name AS org FROM members m LEFT JOIN organizations o ON o.id=m.organization_id AND o.workspace=m.workspace WHERE m.workspace=? ORDER BY m.name,m.id");
 const teams=await repo.all('SELECT mt.member_id,mt.team_id,t.name FROM member_teams mt JOIN teams t ON t.id=mt.team_id AND t.workspace=mt.workspace WHERE mt.workspace=?');
 return rows.map(m=>({...m,profileLabel:PROFILES[m.profile].name,team_ids:teams.filter(t=>t.member_id===m.id).map(t=>t.team_id),teams:teams.filter(t=>t.member_id===m.id).map(t=>t.name)}));
}
export async function directory(repo,actor){
 requirePermission(actor,'directory.read');
 const orgs=await repo.all('SELECT id,name FROM organizations WHERE workspace=? ORDER BY name');
 const teams=await repo.all('SELECT id,name FROM teams WHERE workspace=? ORDER BY name');
 const members=await listMembers(repo);
 // Only fields needed for assignment; no emails or activation state for ordinary staff.
 const filtered=members.filter(m=>m.active&&(actor.scope==='all'|| m.team_ids.some(id=>actor.team_ids.includes(id))||['client','client_admin','approver','manager'].includes(m.profile)));
 return {organizations:orgs,teams:teams.filter(t=>actor.scope==='all'||actor.team_ids.includes(t.id)),members:filtered.map(({id,name,profile,organization_id,team_ids})=>({id,name,profile,organization_id,team_ids}))};
}
function checkedId(value,label){
 const id=Number(value);if(!Number.isSafeInteger(id)||id<1)fail('Некорректный '+label);return id;
}
export async function memberInput(repo,d){
 const name=field(d.name,'Имя',160),email=memberEmail(d.email);
 if(!Object.hasOwn(PROFILES,d.profile))fail('Некорректная роль');
 const profile=d.profile,orgId=d.organization_id?checkedId(d.organization_id,'ID организации'):null;
 if(PROFILES[profile].role==='client'&&!orgId)fail('Для клиента выберите организацию');
 if(orgId&&!await repo.one('SELECT id FROM organizations WHERE workspace=? AND id=?',orgId))fail('Организация не найдена');
 if(!Array.isArray(d.team_ids)||d.team_ids.length>100)fail('Некорректный список команд');
 const ids=[...new Set(d.team_ids.map(x=>checkedId(x,'ID команды')))];
 if(PROFILES[profile].role==='client'&&ids.length)fail('Клиенты не входят в сервисные команды');
 for(const id of ids)if(!await repo.one('SELECT id FROM teams WHERE workspace=? AND id=?',id))fail('Команда не найдена');
 return {name,email,profile,orgId,ids,active:d.active!==false?1:0};
}
export async function saveMember(repo,d,actor,id=null){
 requirePermission(actor,'members.manage');
 const v=await memberInput(repo,d),at=nowISO(),old=id?await findMember(repo,id):null;
 if(id&&!old)fail('Пользователь не найден',404);
 if(old?.demo&&DEMO_MEMBERS.some(x=>x[0]===old.email)&&(!v.active||v.profile!==old.profile||v.email!==old.email||v.orgId!==old.organization_id))fail('Базовый тестовый профиль нельзя отключать или менять его роль');
 if(id===actor.id&&(!v.active||v.profile!=='admin'))fail('Нельзя лишить себя административного доступа',409);
 const duplicate=await repo.one('SELECT id FROM members WHERE workspace=? AND email=?',v.email);
 if(duplicate&&duplicate.id!==id)fail('Email уже используется',409);
 const ops=[];
 if(!old){
  // Atomic create + membership + audit; the unique email constraint is also the join key in the batch.
  ops.push(['INSERT INTO members(workspace,email,name,profile,organization_id,active,demo,created,updated) VALUES(?,?,?,?,?,?,?,?,?)',v.email,v.name,v.profile,v.orgId,v.active,actor.demo?1:0,at,at]);
  for(const team of v.ids)ops.push(['INSERT INTO member_teams(workspace,member_id,team_id) SELECT ?1,id,?2 FROM members WHERE workspace=?1 AND email=?3',team,v.email]);
  ops.push(["INSERT INTO access_audit(workspace,actor_id,action,target_id,details,created) SELECT ?1,?2,'Создание пользователя',id,?3,?4 FROM members WHERE workspace=?1 AND email=?5",actor.id,v.profile+' · '+v.name,at,v.email]);
 }else{
  // SQL guard prevents removing the last active administrator even in competing requests.
  const allowed=" AND (profile<>'admin' OR (?4='admin' AND ?6=1) OR EXISTS(SELECT 1 FROM members peer WHERE peer.workspace=?1 AND peer.id<>?8 AND peer.profile='admin' AND peer.active=1))";
  ops.push(['UPDATE members SET email=?2,name=?3,profile=?4,organization_id=?5,active=?6,updated=?7 WHERE workspace=?1 AND id=?8'+allowed,v.email,v.name,v.profile,v.orgId,v.active,at,id]);
  // Use resulting timestamp + submitted identity as the mutation guard for dependent writes.
  ops.push(['DELETE FROM member_teams WHERE workspace=?1 AND member_id=?2 AND EXISTS(SELECT 1 FROM members WHERE workspace=?1 AND id=?2 AND updated=?3 AND email=?4)',id,at,v.email]);
  for(const team of v.ids)ops.push(['INSERT INTO member_teams(workspace,member_id,team_id) SELECT ?1,id,?2 FROM members WHERE workspace=?1 AND id=?3 AND updated=?4 AND email=?5',team,id,at,v.email]);
  if(!v.active||old.profile!==v.profile||old.email!==v.email||old.organization_id!==v.orgId)ops.push(['DELETE FROM sessions WHERE workspace=?1 AND member_id=?2 AND EXISTS(SELECT 1 FROM members WHERE workspace=?1 AND id=?2 AND updated=?3 AND email=?4)',id,at,v.email],['DELETE FROM invitations WHERE workspace=?1 AND member_id=?2 AND EXISTS(SELECT 1 FROM members WHERE workspace=?1 AND id=?2 AND updated=?3 AND email=?4)',id,at,v.email]);
  if(v.name!==old.name)ops.push(['UPDATE tickets SET requester=?2 WHERE workspace=?1 AND requester_id=?3 AND EXISTS(SELECT 1 FROM members WHERE workspace=?1 AND id=?3 AND updated=?4 AND email=?5)',v.name,id,at,v.email],['UPDATE tickets SET assignee=?2 WHERE workspace=?1 AND assignee_id=?3 AND EXISTS(SELECT 1 FROM members WHERE workspace=?1 AND id=?3 AND updated=?4 AND email=?5)',v.name,id,at,v.email]);
  ops.push(["INSERT INTO access_audit(workspace,actor_id,action,target_id,details,created) SELECT ?1,?2,'Обновление пользователя',id,?3,?4 FROM members WHERE workspace=?1 AND id=?5 AND updated=?4 AND email=?6",actor.id,v.profile+' · '+v.name,at,id,v.email]);
 }
 const result=await repo.batch(ops);
 if(!result[0].meta.changes)fail('Нельзя отключить последнего администратора',409);
 if(!old)id=(await repo.one('SELECT id FROM members WHERE workspace=? AND email=?',v.email)).id;

 return (await listMembers(repo)).find(m=>m.id===id);
}
