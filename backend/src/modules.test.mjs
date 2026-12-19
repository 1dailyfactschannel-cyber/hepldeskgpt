import {checkTransition} from "./workflow.mjs";
import {test} from 'node:test';import assert from 'node:assert/strict';import {openStore} from './store.mjs';import {modules} from './modules.mjs';
const staff={id:'staff',role:'staff'},client={id:'client',role:'client'};
test('published knowledge only and write isolation',()=>{const s=openStore(':memory:'),m=modules(s);m.create('knowledge',{title:'Draft'},staff);m.create('knowledge',{title:'Public',status:'Опубликовано'},staff);assert.equal(m.list('knowledge',client).length,1);assert.throws(()=>m.create('knowledge',{title:'bad'},client));s.close();});
test('account secrets excluded',()=>{const s=openStore(':memory:'),m=modules(s);m.create('users',{title:'agent',role:'staff',password:'long-password-123'},staff);assert.equal(m.account('agent','long-password-123').role,'staff');assert.equal(m.list('users',staff)[0].hash,undefined);assert.throws(()=>m.list('users',client));s.close();});
test('automation and private notifications',()=>{const s=openStore(':memory:'),m=modules(s);m.create('rules',{title:'urgent',status:'Активно',priority:'Высокий',assignee:'agent'},staff);const t={id:1,owner:'client',priority:'Высокий'};m.apply(t);assert.equal(t.assignee,'agent');m.notify(t,'update');assert.equal(m.list('notifications',client).length,1);assert.equal(m.list('notifications',{id:'other',role:'client'}).length,0);s.close();});
test('approval decision',()=>{const s=openStore(':memory:'),m=modules(s);s.save({id:1},'staff','create');const r=m.create('approvals',{title:'Change',ticket:1},staff);assert.throws(()=>m.decide(r.id,'Одобрено',client));assert.equal(m.decide(r.id,'Одобрено',staff).status,'Одобрено');assert.throws(()=>m.decide(r.id,'Отклонено',staff));s.close();});

test('rejected approval can be resubmitted without losing history',()=>{
 const s=openStore(':memory:'),m=modules(s);
 s.save({id:1,type:'Изменение'},'staff','create');
 const first=m.create('approvals',{title:'Round one',ticket:1},staff);
 assert.throws(()=>m.create('approvals',{title:'Duplicate pending',ticket:1},staff));
 m.decide(first.id,'Отклонено',staff);
 const second=m.create('approvals',{title:'Round two',ticket:1},staff);
 assert.equal(second.round,2);
 m.decide(second.id,'Одобрено',staff);
 const records=s.records('approvals');
 assert.equal(records.length,2);
 checkTransition({id:1,type:'Изменение',status:'В работе'},'Решена',records);
 s.close();
});
