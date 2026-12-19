import test from 'node:test';
import assert from 'node:assert/strict';
import {api} from '../server/api.js';
import {localDb} from '../server/local-db.js';
const db=localDb(),env={DB:db,MODE:'preview'};
async function call(path,{portal='service',profile='',identity='owner',method='GET',body,status=200}={}){
 const r=await api(new Request('https://test/api/v1/'+path,{method,headers:{'oai-authenticated-user-id':identity,'x-helpdesk-portal':portal,'x-helpdesk-demo-profile':profile,'content-type':'application/json'},body:body?JSON.stringify(body):undefined}),env);
 const data=await r.json();assert.equal(r.status,status,JSON.stringify(data));return data;
}
test('real API: identity, customer visibility, create, staff reply and transition, isolation',async()=>{
 const all=await call('tickets'),client=await call('tickets',{portal:'customer'});assert.equal(all.length,8);assert.ok(client.length<all.length);
 const t=await call('tickets',{portal:'customer',method:'POST',body:{type:'Инцидент',subject:'Проверка',description:'Новая заявка'},status:201});
 await call('tickets/'+t.id+'/messages',{method:'POST',body:{body:'Внутренне',internal:true},status:201});
 await call('tickets/'+t.id+'/messages',{method:'POST',body:{body:'Ответ клиента'},status:201});
 const visible=await call('tickets/'+t.id,{portal:'customer'});assert.equal(visible.messages.length,1);assert.ok(visible.first_response);
 const detail=await call('tickets/'+t.id);const updated=await call('tickets/'+t.id,{method:'PATCH',body:{status:'В работе',version:detail.version}});assert.equal(updated.status,'В работе');
 await call('tickets/'+t.id,{method:'PATCH',body:{status:'Закрыта',version:updated.version},status:409});
 await call('tickets/'+t.id,{identity:'other',status:404});
 await call('tickets/'+t.id,{portal:'customer',method:'PATCH',body:{status:'Решена'},status:403});
 await call('rules',{portal:'customer',status:403});
});
test('change gate, approval and monitoring',async()=>{
 let t=await call('tickets',{method:'POST',body:{type:'Изменение',subject:'Change',description:'Update'},status:201});
 for(const stage of ['Оценка','Согласование'])t=await call('tickets/'+t.id,{method:'PATCH',body:{status:stage,version:t.version}});
 await call('tickets/'+t.id,{method:'PATCH',body:{status:'Запланирована',version:t.version},status:409});
 const manager=(await call('members')).find(m=>m.profile==='manager');
 await call('tickets/'+t.id+'/approval',{method:'POST',body:{approver_id:manager.id},status:201});
 const approvals=await call('approvals');await call('approvals/'+approvals[0].id,{method:'POST',body:{status:'Одобрено'},status:403});await call('approvals/'+approvals[0].id,{profile:'manager',method:'POST',body:{status:'Одобрено'}});
 t=await call('tickets/'+t.id);t=await call('tickets/'+t.id,{method:'PATCH',body:{status:'Запланирована',version:t.version}});assert.equal(t.status,'Запланирована');
 const e=(await call('events'))[0];await call('events/'+e.id+'/incident',{method:'POST',body:{},status:201});await call('events/'+e.id+'/incident',{method:'POST',body:{},status:409});
});
test('calendar, publication, major incident, routing and linked issue validation',async()=>{
 await call('calendars',{method:'POST',body:{name:'Рабочая неделя',offset_minutes:180,start_hour:9,end_hour:18,weekdays:'1,2,3,4,5',holidays:'2026-12-31'},status:201});
 const c=(await call('calendars'))[0];
 await call('policies',{method:'PATCH',body:{priority:'Средний',response_minutes:60,resolution_minutes:480,ola_minutes:120,calendar_id:c.id}});
 assert.equal((await call('policies')).find(x=>x.priority==='Средний').calendar.id,c.id);
 await call('calendars',{portal:'customer',status:403});
 await call('knowledge',{method:'POST',body:{title:'Скрытая статья',body:'Внутреннее содержание',category:'Тест',published:false},status:201});
 assert.ok(!(await call('knowledge',{portal:'customer'})).some(x=>x.title==='Скрытая статья'));
 await call('rules',{method:'POST',body:{title:'Критические инциденты',priority:'Критический',team:'Инженеры',assignee:'Анна Смирнова',active:true},status:201});
 const t=await call('tickets',{method:'POST',body:{type:'Инцидент',subject:'Массовый сбой',description:'Демо',major:true},status:201});
 assert.equal(t.priority,'Критический');assert.equal(t.major,1);assert.equal(t.team,'Инженеры');
 const linked=await call('tickets',{method:'POST',body:{type:'Инцидент',subject:'Связанный',description:'Демо',parent_id:t.id},status:201});
 await call('tickets/'+t.id,{method:'PATCH',body:{version:t.version,parent_id:linked.id},status:400});
});
