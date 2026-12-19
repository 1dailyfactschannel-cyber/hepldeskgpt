import {TYPES,PRIORITIES,fail,field,optional,pick,nextStatuses,transition,slaInfo,nowISO} from '../core/domain.js';
import {canAccessTicket,canAssignTeam,permission,requirePermission,PROFILES} from '../core/access.js';
import {findMember} from './members.js';
import {randomToken} from './auth.js';

export function recordId(v){const id=Number(v);if(!/^\d+$/.test(String(v||''))||!Number.isSafeInteger(id)||id<1)fail('Некорректный идентификатор');return id;}
export async function visibleTickets(repo,actor){
 requirePermission(actor,'ticket.read');
 let condition='',params=[];
 if(actor.scope==='team'){
  condition=' AND (assignee_id=? OR (team_id IS NULL AND assignee_id IS NULL)'+(actor.team_ids.length?' OR team_id IN ('+actor.team_ids.map(()=>'?').join(',')+')':'')+')';params=[actor.id,...actor.team_ids];
 }else if(actor.scope==='approval'){
  condition=' AND EXISTS(SELECT 1 FROM approvals a WHERE a.workspace=tickets.workspace AND a.ticket_id=tickets.id AND a.approver_id=?)';params=[actor.id];
 }else if(['own','organization'].includes(actor.scope)){
  condition=" AND type IN ('Инцидент','Запрос на обслуживание') AND organization_id=?";params=[actor.organization_id];
  if(actor.scope==='own'){condition+=' AND requester_id=?';params.push(actor.id);}
 }
 return repo.all('SELECT * FROM tickets WHERE workspace=?'+condition+' ORDER BY updated DESC,id DESC LIMIT 1000',...params);
}
export async function ticketView(repo,t,actor,policies,detail=false){
 const result={...t,sla:slaInfo(t,policies.find(p=>p.priority===t.priority)||{response_minutes:240,resolution_minutes:1440,ola_minutes:480})};
 delete result.workspace;delete result.mutation_id;
 result.canUpdate=permission(actor,'ticket.update');result.canComment=actor.role==='client'||permission(actor,'ticket.update');
 result.canInternal=permission(actor,'ticket.internal');result.canApprove=permission(actor,'approval.request');
 if(detail){
  result.messages=(await repo.all('SELECT * FROM messages WHERE workspace=? AND ticket_id=?'+(!permission(actor,'ticket.internal')?' AND internal=0':'')+' ORDER BY id',t.id)).map(({workspace,...m})=>m);
  if(permission(actor,'ticket.audit'))result.audit=(await repo.all('SELECT * FROM audit WHERE workspace=? AND ticket_id=? ORDER BY id DESC',t.id)).map(({workspace,...a})=>a);
  if(permission(actor,'approval.read')){const a=await repo.one('SELECT * FROM approvals WHERE workspace=? AND ticket_id=? ORDER BY round DESC LIMIT 1',t.id);if(a){const {workspace,...value}=a;result.approval=value;}else result.approval=null;}
  if(result.canUpdate)result.next=nextStatuses(t,result.approval?.status);
 }
 if(actor.role==='client'){
  for(const key of ['team','team_id','parent_id','paused_ms','paused_work_ms','pause_started','version','requester_id','organization_id','assignee_id','assigned_at'])delete result[key];
  delete result.sla.olaDue;
 }
 return result;
}
async function resolveTeam(repo,value,legacy){
 const team=value?await repo.one('SELECT id,name FROM teams WHERE workspace=? AND id=?',recordId(value)):legacy?await repo.one('SELECT id,name FROM teams WHERE workspace=? AND name=?',legacy):null;
 if((value||legacy)&&!team)fail('Команда не найдена');
 return team;
}
async function resolveAssignee(repo,value,legacy,team){
 const member=value?await findMember(repo,recordId(value)):legacy?await repo.one('SELECT * FROM members WHERE workspace=? AND name=? AND active=1',legacy):null;
 if((value||legacy)&&(!member||!member.active||!['admin','manager','agent'].includes(member.profile)))fail('Исполнитель не найден или недоступен');
 if(member&&team&&!await repo.one('SELECT member_id FROM member_teams WHERE workspace=? AND member_id=? AND team_id=?',member.id,team.id))fail('Исполнитель не входит в выбранную команду');
 return member;
}
async function assertAssignable(repo,actor,member){
 if(!member||actor.scope==='all'||member.id===actor.id)return;
 const teams=await repo.all('SELECT team_id FROM member_teams WHERE workspace=? AND member_id=?',member.id);
 if(!teams.some(t=>actor.team_ids.includes(t.team_id)))fail('Нет доступа к назначению этого сотрудника',403);
}
export async function createTicket(repo,d,actor){
 requirePermission(actor,'ticket.create');
 const type=pick(d.type,TYPES,'тип'),subject=field(d.subject,'Тема'),description=field(d.description,'Описание',12000),at=nowISO();
 let priority=pick(d.priority||'Средний',PRIORITIES,'приоритет');
 if(actor.role==='client'&&!TYPES.slice(0,2).includes(type))fail('Нет доступа к процессу',403);
 let requester=actor,organization=actor.organization_id?await repo.one('SELECT id,name FROM organizations WHERE workspace=? AND id=?',actor.organization_id):null;
 let team=null,assignee=null,parent=null;
 if(actor.role==='staff'){
  if(d.requester_id){requester=await findMember(repo,recordId(d.requester_id));if(!requester?.active)fail('Заявитель не найден');}
  const orgId=d.organization_id?recordId(d.organization_id):requester.organization_id;
  organization=orgId?await repo.one('SELECT id,name FROM organizations WHERE workspace=? AND id=?',orgId):null;
  if(orgId&&!organization)fail('Организация не найдена');
  if(['client','client_admin'].includes(requester.profile)&&requester.organization_id!==organization?.id)fail('Заявитель не входит в указанную организацию');
  // Staff must use stable directory IDs. Legacy demo strings only resolve to known records.
  team=await resolveTeam(repo,d.team_id,actor.demo?optional(d.team):'');
  if(!canAssignTeam(actor,team?.id))fail('Нет доступа к команде',403);
  assignee=await resolveAssignee(repo,d.assignee_id,actor.demo?optional(d.assignee):'',team);await assertAssignable(repo,actor,assignee);
  if(d.parent_id){parent=recordId(d.parent_id);if(!canAccessTicket(await repo.ticket(parent),actor))fail('Связанная заявка не найдена',404);}
 }
 if(d.catalog_id){const item=await repo.one('SELECT * FROM catalog WHERE workspace=? AND id=? AND active=1',recordId(d.catalog_id));if(!item)fail('Услуга недоступна');team=await resolveTeam(repo,null,item.team);priority=item.priority;assignee=null;}
 const major=actor.role==='staff'&&type==='Инцидент'&&d.major===true?1:0;
 if(major)priority='Критический';
 const rule=await repo.one('SELECT * FROM rules WHERE workspace=? AND priority=? AND active=1 ORDER BY id DESC LIMIT 1',priority);
 if(rule){team=await resolveTeam(repo,null,rule.team);assignee=await resolveAssignee(repo,null,rule.assignee,team);}
 const mutation=randomToken();
 // One batch commits ticket, audit, and notification together. No last_insert_rowid dependency.
 await repo.batch([
 ['INSERT INTO tickets(workspace,subject,description,type,priority,status,org,requester,assignee,team,category,created,updated,parent_id,major,assigned_at,requester_id,assignee_id,organization_id,team_id,mutation_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',subject,description,type,priority,'Новая',organization?.name||'Сервисная служба',requester.name,assignee?.name||'',team?.name||'',optional(d.category),at,at,parent,major,team?at:null,requester.id,assignee?.id||null,organization?.id||null,team?.id||null,mutation],
 ["INSERT INTO audit(workspace,ticket_id,actor,action,details,created) SELECT ?1,id,?2,'Создание',?3,?4 FROM tickets WHERE workspace=?1 AND mutation_id=?5",actor.name,type,at,mutation],
 ["INSERT INTO notifications(workspace,ticket_id,recipient,text,created) SELECT ?1,id,'staff',?2,?3 FROM tickets WHERE workspace=?1 AND mutation_id=?4",'Новое обращение: '+subject,at,mutation]
 ]);
 return repo.one('SELECT * FROM tickets WHERE workspace=? AND mutation_id=?',mutation);
}
export async function updateTicket(repo,t,d,actor){
 requirePermission(actor,'ticket.update');const before={...t},at=nowISO();
 if(d.version!==t.version)fail('Карточка изменилась. Обновите страницу.',409);
 if(d.priority!==undefined)t.priority=pick(d.priority,PRIORITIES,'приоритет');
 if(d.team_id!==undefined||d.assignee_id!==undefined||d.team!==undefined||d.assignee!==undefined){
  requirePermission(actor,'ticket.assign');
  const team=d.team_id!==undefined||d.team!==undefined?await resolveTeam(repo,d.team_id,actor.demo?optional(d.team):''):await resolveTeam(repo,t.team_id,'');
  if(!canAssignTeam(actor,team?.id))fail('Нет доступа к команде',403);
  const assignee=d.assignee_id!==undefined||d.assignee!==undefined?await resolveAssignee(repo,d.assignee_id,actor.demo?optional(d.assignee):'',team):await resolveAssignee(repo,t.assignee_id,'',team);
  await assertAssignable(repo,actor,assignee);
  t.team_id=team?.id||null;t.team=team?.name||'';t.assignee_id=assignee?.id||null;t.assignee=assignee?.name||'';
  if(t.team_id!==before.team_id)t.assigned_at=t.team_id?at:null;
 }
 if(d.major!==undefined&&t.type==='Инцидент')t.major=d.major===true?1:0;
 if(t.major)t.priority='Критический';
 if(d.category!==undefined)t.category=optional(d.category);
 if(d.parent_id!==undefined){const id=d.parent_id?recordId(d.parent_id):null;
  if(id===t.id||id&&!canAccessTicket(await repo.ticket(id),actor))fail('Недопустимая связанная заявка');
  let ancestor=id,seen=new Set([t.id]);while(ancestor){if(seen.has(ancestor))fail('Циклическая связь заявок');seen.add(ancestor);ancestor=(await repo.ticket(ancestor))?.parent_id;}t.parent_id=id;
 }
 if(d.status!==undefined){
  const approval=await repo.one('SELECT * FROM approvals WHERE workspace=? AND ticket_id=? ORDER BY round DESC LIMIT 1',t.id);
  const p=(await repo.policies()).find(p=>p.priority===t.priority);
  transition(t,d.status,approval?.status,at,t.priority==='Критический'?null:p?.calendar);
 }
 const fields=['priority','status','assignee','team','category','parent_id','resolved','pause_started','paused_ms','paused_work_ms','major','assigned_at','assignee_id','team_id'];
 const labels={priority:'Приоритет',status:'Статус',assignee:'Исполнитель',team:'Команда',category:'Категория',parent_id:'Связанная заявка',resolved:'Дата решения',pause_started:'Пауза SLA',paused_ms:'Пауза, мс',paused_work_ms:'Рабочая пауза, мс',major:'Массовый инцидент',assigned_at:'Назначение',assignee_id:'ID исполнителя',team_id:'ID команды'};
 const changed=fields.filter(k=>before[k]!==t[k]);
 const changes=changed.filter(k=>!['assignee_id','team_id','paused_work_ms','paused_ms'].includes(k)).map(k=>labels[k]+': '+(before[k]||'—')+' → '+(t[k]||'—'));
 if(changed.length&&!changes.length)changes.push('Обновлены идентификаторы назначения / SLA');
 if(!changes.length)return before;
 const mutation=randomToken(),n=fields.length;
 const ops=[
 ['UPDATE tickets SET '+fields.map((k,i)=>k+'=?'+(i+2)).join(',')+',updated=?'+(n+2)+',mutation_id=?'+(n+3)+',version=version+1 WHERE workspace=?1 AND id=?'+(n+4)+' AND version=?'+(n+5),...fields.map(k=>t[k]),at,mutation,t.id,before.version],
 ["INSERT INTO audit(workspace,ticket_id,actor,action,details,created) SELECT ?1,id,?2,'Изменение',?3,?4 FROM tickets WHERE workspace=?1 AND mutation_id=?5",actor.name,changes.join('; '),at,mutation],
 ["INSERT INTO notifications(workspace,ticket_id,recipient,text,created) SELECT ?1,id,'customer',?2,?3 FROM tickets WHERE workspace=?1 AND mutation_id=?4",'Обращение обновлено: '+t.subject,at,mutation]
 ];
 const r=await repo.batch(ops);
 if(!r[0].meta.changes)fail('Карточка изменилась. Обновите страницу.',409);
 return repo.ticket(t.id);
}
