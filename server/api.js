import {PROFILES,canAccessTicket,permission,requirePermission,publicActor} from '../core/access.js';
import {listMembers,saveMember,directory,findMember} from './members.js';
import {resolveActor,handleAuth,checkMutationOrigin,issueInvitation} from './auth.js';
import {recordId,visibleTickets,ticketView,createTicket,updateTicket} from './tickets.js';
import {PRIORITIES,fail,field,optional,pick,nowISO} from '../core/domain.js';
const json=(value,status=200)=>new Response(JSON.stringify(value,(key,v)=>['workspace','password_hash','token_hash','mutation_id'].includes(key)?undefined:v),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const numeric=(v,min,max)=>{v=Number(v);if(!Number.isInteger(v)||v<min||v>max)fail('Некорректное число');return v;};
async function readBody(req){if(!req.headers.get('content-type')?.includes('application/json'))fail('Ожидается JSON',415);const raw=await req.text();if(raw.length>64000)fail('Слишком большой запрос',413);try{const d=JSON.parse(raw);if(!d||Array.isArray(d)||typeof d!=='object')throw Error();return d;}catch{fail('Некорректный JSON');}}
async function handleApi(req,env){
  const url=new URL(req.url),path=url.pathname.slice(8).split('/').filter(Boolean),[resource,id,action]=path;
  const get=req.method==='GET',post=req.method==='POST',patch=req.method==='PATCH';
  if(!get&&!post&&!patch)fail('Метод не поддерживается',405);
  checkMutationOrigin(req,env);
  if(resource==='auth')return handleAuth(req,env,id);
  const {actor,repo}=await resolveActor(req,env);
  const d=get?{}:await readBody(req);
  if(resource==='me'&&get)return json(publicActor(actor));
  if(resource==='directory'&&get)return json(await directory(repo,actor));
  if(resource==='roles'&&get){requirePermission(actor,'members.manage');return json(Object.entries(PROFILES).map(([id,p])=>({id,...p})));}
  if(resource==='access-audit'&&get){requirePermission(actor,'members.manage');return json(await repo.all('SELECT a.id,a.action,a.details,a.created,a.target_id,m.name AS actor FROM access_audit a LEFT JOIN members m ON m.id=a.actor_id AND m.workspace=a.workspace WHERE a.workspace=? ORDER BY a.id DESC LIMIT 500'));}
  if(resource==='members'){
    requirePermission(actor,'members.manage');
    if(get&&!id)return json(await listMembers(repo));
    if(post&&!id)return json(await saveMember(repo,d,actor),201);
    if(patch&&id&&!action)return json(await saveMember(repo,d,actor,recordId(id)));
    if(post&&id&&action==='invite'){
      if(actor.demo)fail('Приглашения доступны только в рабочем режиме',403);
      return json(await issueInvitation(repo,recordId(id),actor.id),201);
    }
    fail('Маршрут не найден',404);
  }
  if(resource==='tickets'){
    const policies=await repo.policies();
    if(!id&&get){const rows=await visibleTickets(repo,actor);return json(await Promise.all(rows.map(t=>ticketView(repo,t,actor,policies))));}
    if(!id&&post){const t=await createTicket(repo,d,actor);return json({id:t.id,...(canAccessTicket(t,actor)?await ticketView(repo,t,actor,policies):{})},201);}
    let t=await repo.ticket(recordId(id));if(!t||!canAccessTicket(t,actor))fail('Обращение не найдено',404);
    if(!action&&get)return json(await ticketView(repo,t,actor,policies,true));
    if(!action&&patch)return json(await ticketView(repo,await updateTicket(repo,t,d,actor),actor,policies,true));
    if(action==='messages'&&post){
      if(actor.role!=='client')requirePermission(actor,'ticket.update');
      if(d.internal===true)requirePermission(actor,'ticket.internal');
      const body=field(d.body,'Сообщение',12000),internal=d.internal===true?1:0,at=nowISO();
      const ops=[['INSERT INTO messages(workspace,ticket_id,author,body,internal,created) VALUES(?,?,?,?,?,?)',t.id,actor.name,body,internal,at],repo.auditOp(t.id,actor.name,internal?'Внутренняя заметка':'Ответ','',at),['UPDATE tickets SET updated=?2,version=version+1 WHERE workspace=?1 AND id=?3',at,t.id]];
      if(actor.role==='staff'&&!internal)ops.push(['UPDATE tickets SET first_response=COALESCE(first_response,?2) WHERE workspace=?1 AND id=?3',at,t.id]);
      if(!internal)ops.push(['INSERT INTO notifications(workspace,ticket_id,recipient,text,created) VALUES(?,?,?,?,?)',t.id,actor.role==='staff'?'customer':'staff','Новый ответ: '+t.subject,at]);
      await repo.batch(ops);return json(await ticketView(repo,await repo.ticket(t.id),actor,policies,true),201);
    }
    if(action==='approval'&&post){
      requirePermission(actor,'approval.request');if(t.type!=='Изменение'||t.status!=='Согласование')fail('Согласование доступно на соответствующем этапе изменения',409);
      const old=await repo.one('SELECT * FROM approvals WHERE workspace=? AND ticket_id=? ORDER BY round DESC LIMIT 1',t.id),at=nowISO();
      if(old?.status==='Ожидает')fail('Согласование уже запущено',409);
      const approver=await findMember(repo,recordId(d.approver_id));
      if(!approver?.active||!['manager','approver','admin'].includes(approver.profile)||approver.id===actor.id)fail('Выберите другого уполномоченного согласующего');
      await repo.batch([['INSERT INTO approvals(workspace,ticket_id,round,approver,created,approver_id,requested_by) VALUES(?,?,?,?,?,?,?)',t.id,(old?.round||0)+1,approver.name,at,approver.id,actor.id],repo.auditOp(t.id,actor.name,'Согласование','Запрошено',at)]);
      return json({ok:true},201);
    }
    fail('Маршрут не найден',404);
  }
  if(resource==='approvals'){
    requirePermission(actor,'approval.read');
    if(get&&!id){
      const rows=await repo.all('SELECT a.*,t.subject FROM approvals a JOIN tickets t ON a.ticket_id=t.id AND t.workspace=a.workspace WHERE a.workspace=? ORDER BY a.id DESC');
      const visible=new Set((await visibleTickets(repo,actor)).map(t=>t.id));
      return json(rows.filter(a=>visible.has(a.ticket_id)).map(({workspace,...a})=>({...a,canDecide:permission(actor,'approval.decide')&&a.approver_id===actor.id&&a.requested_by!==actor.id})));
    }
    if(post&&id){requirePermission(actor,'approval.decide');const a=await repo.one('SELECT * FROM approvals WHERE workspace=? AND id=?',recordId(id));if(!a||a.status!=='Ожидает')fail('Согласование завершено или не найдено',409);
      if(a.approver_id!==actor.id||a.requested_by===actor.id)fail('Решение может принять только назначенный согласующий',403);
      const decision=pick(d.status,['Одобрено','Отклонено'],'решение'),at=nowISO(),comment=optional(d.comment,2000);
      const out=await repo.run('UPDATE approvals SET status=?2,comment=?3,decided=?4 WHERE workspace=?1 AND id=?5 AND status=\'Ожидает\'',decision,comment,at,a.id);if(!out.meta.changes)fail('Согласование завершено',409);
      await repo.run(...repo.auditOp(a.ticket_id,actor.name,'Решение по согласованию',decision,at));return json({ok:true});
    }
  }
  if(resource==='notifications'){
    const recipient=actor.role==='staff'?'staff':'customer';
    if(get){
      const list=await repo.all('SELECT n.id,n.ticket_id,n.text,n.created,CASE WHEN r.member_id IS NULL THEN 0 ELSE 1 END AS read FROM notifications n LEFT JOIN notification_reads r ON r.workspace=n.workspace AND r.notification_id=n.id AND r.member_id=?2 WHERE n.workspace=?1 AND n.recipient=?3 ORDER BY n.id DESC LIMIT 1000',actor.id,recipient);
      const visible=new Set((await visibleTickets(repo,actor)).map(t=>t.id));return json(list.filter(n=>visible.has(n.ticket_id)));
    }
    if(post&&id){const n=await repo.one('SELECT * FROM notifications WHERE workspace=? AND id=? AND recipient=?',recordId(id),recipient);
      if(!n||!canAccessTicket(await repo.ticket(n.ticket_id),actor))fail('Уведомление не найдено',404);
      await repo.run('INSERT OR IGNORE INTO notification_reads(workspace,notification_id,member_id,read_at) VALUES(?,?,?,?)',n.id,actor.id,nowISO());return json({ok:true});
    }
  }
  if(resource==='policies'){
    requirePermission(actor,'policy.read');if(get)return json(await repo.policies());
    if(patch){requirePermission(actor,'policy.write');const priority=pick(d.priority,PRIORITIES,'приоритет'),response=numeric(d.response_minutes,1,43200),resolution=numeric(d.resolution_minutes,response,86400),ola=numeric(d.ola_minutes,1,resolution);
      const calendar=d.calendar_id?recordId(String(d.calendar_id)):null;
      if(calendar&&!await repo.one('SELECT * FROM calendars WHERE workspace=? AND id=?',calendar))fail('Календарь не найден');
      await repo.run('UPDATE policies SET response_minutes=?2,resolution_minutes=?3,ola_minutes=?4,calendar_id=?5 WHERE workspace=?1 AND priority=?6',response,resolution,ola,calendar,priority);return json({ok:true});}
  }
  if(resource==='events'){
    requirePermission(actor,'monitor.read');if(get)return json(await repo.all('SELECT * FROM events WHERE workspace=? ORDER BY id DESC'));
    if(post&&!id){requirePermission(actor,'monitor.write');const out=await repo.run('INSERT INTO events(workspace,title,source,severity,created) VALUES(?,?,?,?,?)',field(d.title,'Событие'),field(d.source,'Источник'),pick(d.severity,PRIORITIES,'важность'),nowISO());return json({id:out.meta.last_row_id},201);}
    if(post&&id&&action==='incident'){requirePermission(actor,'monitor.write');const e=await repo.one('SELECT * FROM events WHERE workspace=? AND id=?',recordId(id));if(!e||e.ticket_id)fail('Событие уже обработано или отсутствует',409);const t=await createTicket(repo,{subject:e.title,description:'Событие мониторинга: '+e.source,type:'Инцидент',priority:e.severity,team_id:(await repo.one("SELECT id FROM teams WHERE workspace=? AND name='Инженеры'"))?.id},actor);await repo.run('UPDATE events SET ticket_id=?2,state=\'Инцидент создан\' WHERE workspace=?1 AND id=?3',t.id,e.id);return json(t,201);}
  }
  const configs={
    calendars:{cols:['name','offset_minutes','start_hour','end_hour','weekdays','holidays'],values:x=>{
      const start=numeric(x.start_hour,0,23),end=numeric(x.end_hour,start+1,24);
      const weekdays=field(x.weekdays,'Рабочие дни',20).split(',').map(v=>v.trim());if(weekdays.some(v=>!['0','1','2','3','4','5','6'].includes(v)))fail('Дни недели: 0–6 через запятую');
      const holidays=optional(x.holidays,2000).split(',').map(x=>x.trim()).filter(Boolean);if(holidays.some(v=>!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v))fail('Даты праздников: ГГГГ-ММ-ДД');
      return [field(x.name,'Название'),numeric(x.offset_minutes,-720,840),start,end,[...new Set(weekdays)].join(','),holidays.join(',')];
    }},
    organizations:{cols:['name','contact'],values:x=>[field(x.name,'Организация'),optional(x.contact)]},
    teams:{cols:['name','lead'],values:x=>[field(x.name,'Команда'),optional(x.lead)]},
    knowledge:{cols:['title','body','category','published','updated'],values:x=>[field(x.title,'Название'),field(x.body,'Статья',12000),field(x.category,'Категория'),x.published?1:0,nowISO()]},
    catalog:{cols:['title','description','team','priority','active'],values:x=>[field(x.title,'Название'),field(x.description,'Описание',4000),field(x.team,'Команда'),pick(x.priority,PRIORITIES,'приоритет'),x.active===false?0:1]},
    rules:{cols:['title','priority','team','assignee','active'],values:x=>[field(x.title,'Правило'),pick(x.priority,PRIORITIES,'приоритет'),field(x.team,'Команда'),optional(x.assignee),x.active===false?0:1]}
  };
  if(Object.hasOwn(configs,resource)){
    const c=configs[resource],publicResource=['knowledge','catalog'].includes(resource);
    const capability=publicResource?resource:(['organizations','teams'].includes(resource)?'directory':'policy');
    if(get){requirePermission(actor,capability+'.read');return json(await repo.all('SELECT * FROM '+resource+' WHERE workspace=?'+(actor.role==='client'?(resource==='knowledge'?' AND published=1':' AND active=1'):'')+' ORDER BY id DESC'));}
    requirePermission(actor,capability+'.write');const values=c.values(d);
    if(['catalog','rules'].includes(resource)){
      const team=await repo.one('SELECT id FROM teams WHERE workspace=? AND name=?',d.team.trim());
      if(!team)fail('Выберите существующую команду');
      if(resource==='rules'&&d.assignee?.trim()){
        const member=await repo.one("SELECT m.id FROM members m JOIN member_teams mt ON mt.member_id=m.id AND mt.workspace=m.workspace WHERE m.workspace=? AND m.name=? AND mt.team_id=? AND m.active=1 AND m.profile IN ('admin','manager','agent')",d.assignee.trim(),team.id);
        if(!member)fail('Исполнитель должен входить в выбранную команду');
      }
    }
    if(post&&!id){await repo.run('INSERT INTO '+resource+'(workspace,'+c.cols.join(',')+') VALUES('+Array(values.length+1).fill('?').join(',')+')',...values);return json({ok:true},201);}
    if(patch&&id){
      const rid=recordId(id),old=await repo.one('SELECT * FROM '+resource+' WHERE workspace=? AND id=?',rid);if(!old)fail('Запись не найдена',404);
      const ops=[['UPDATE '+resource+' SET '+c.cols.map((k,i)=>k+'=?'+(i+2)).join(',')+' WHERE workspace=?1 AND id=?'+(c.cols.length+2),...values,rid]];
      if(resource==='organizations'&&old.name!==values[0])ops.push(['UPDATE tickets SET org=?2 WHERE workspace=?1 AND organization_id=?3',values[0],rid]);
      if(resource==='teams'&&old.name!==values[0])ops.push(['UPDATE tickets SET team=?2 WHERE workspace=?1 AND team_id=?3',values[0],rid],['UPDATE rules SET team=?2 WHERE workspace=?1 AND team=?3',values[0],old.name],['UPDATE catalog SET team=?2 WHERE workspace=?1 AND team=?3',values[0],old.name]);
      await repo.batch(ops);return json({ok:true});
    }
  }
  fail('Маршрут не найден',404);
}
export async function api(req,env){
  try{return await handleApi(req,env);}catch(e){if(!e.status)console.error('API error',e.message);return json({error:e.status?e.message:'Ошибка сервера'},e.status||500);}
}
