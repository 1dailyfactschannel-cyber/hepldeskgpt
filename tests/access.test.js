import test from 'node:test';
import assert from 'node:assert/strict';
import {api} from '../server/api.js';
import {localDb} from '../server/local-db.js';
import {Repository} from '../server/database.js';
import {initializeEmpty} from '../server/members.js';
import {issueInvitation} from '../server/auth.js';
import {hashPassword,verifyPassword} from '../server/password.js';

const DB=localDb(),env={DB,MODE:'preview'};
async function preview(path,{profile='admin',portal='service',method='GET',body,status=200,identity='preview-owner'}={}){
 const r=await api(new Request('https://demo.test/api/v1/'+path,{method,headers:{'oai-authenticated-user-id':identity,'x-helpdesk-portal':portal,'x-helpdesk-demo-profile':profile,'content-type':'application/json'},body:body?JSON.stringify(body):undefined}),env);
 const data=await r.json();assert.equal(r.status,status,JSON.stringify(data));return data;
}
test('preview roles are restricted server-side, with a tenant-isolated member directory',async()=>{
 const members=await preview('members');assert.equal(members.length,7);
 assert.ok(members.every(m=>!('password_hash' in m)));
 const admin=await preview('me');assert.equal(admin.profile,'admin');
 const agent=await preview('me',{profile:'agent'});assert.equal(agent.profile,'agent');assert.ok(!agent.pages.includes('members'));
 await preview('members',{profile:'agent',status:403});
 await preview('policies',{profile:'agent',status:403});
 await preview('organizations',{profile:'agent',method:'POST',body:{name:'Unauthorized'},status:403});
 const all=await preview('tickets'),team=await preview('tickets',{profile:'agent'});
 assert.ok(team.length<all.length);
 const engineering=all.find(t=>t.team==='Инженеры');assert.ok(engineering);
 await preview('tickets/'+engineering.id,{profile:'agent',status:404});
 const other=(await preview('members',{identity:'other-preview'}));assert.ok(!other.some(m=>members.some(v=>v.id===m.id)));
 const orgs=(await preview('directory')).organizations;
 const result=await preview('members',{method:'POST',body:{name:'Новый клиент',email:'new@demo.invalid',profile:'client',organization_id:orgs.find(o=>o.name==='ООО «Вектор»').id,team_ids:[],active:true},status:201});
 assert.ok(result.id);
 assert.ok((await preview('access-audit')).some(a=>a.target_id===result.id));
 await preview('members/'+admin.id,{method:'PATCH',body:{name:admin.name,email:admin.email,profile:'client',organization_id:orgs[0].id,team_ids:[],active:true},status:400});
});
test('client organization scope, explicit internal message rejection and per-user read state',async()=>{
 const orgAdmin=await preview('tickets',{portal:'customer',profile:'client_admin'});
 const client=await preview('tickets',{portal:'customer',profile:'client'});assert.equal(client.length,0);assert.ok(orgAdmin.length>0);
 const t=await preview('tickets',{portal:'customer',profile:'client',method:'POST',body:{type:'Инцидент',subject:'Проверка прав',description:'Демо',requester_id:orgAdmin[0].requester_id},status:201});
 assert.ok((await preview('tickets',{portal:'customer',profile:'client_admin'})).some(x=>x.id===t.id));
 assert.ok(!(await preview('tickets',{portal:'customer',profile:'client'})).some(x=>x.id===orgAdmin[0].id));
 await preview('tickets/'+t.id+'/messages',{portal:'customer',profile:'client',method:'POST',body:{body:'Запрещено',internal:true},status:403});
 const adminNotifications=await preview('notifications');const item=adminNotifications.find(x=>x.ticket_id===t.id);assert.ok(item);
 await preview('notifications/'+item.id,{method:'POST',body:{}});
 assert.equal((await preview('notifications')).find(x=>x.id===item.id).read,1);
 assert.equal((await preview('notifications',{profile:'manager'})).find(x=>x.id===item.id).read,0);
});
test('production: one-time activation, hashed credentials and sessions, no role spoofing, session revocation',async()=>{
 const db=localDb(),workspace='production-test',repo=new Repository(db,workspace),runtime={DB:db,MODE:'production',WORKSPACE_ID:workspace,PUBLIC_ORIGIN:'https://prod.test',AUTH:{hashPassword,verifyPassword}};
 await initializeEmpty(repo);
 const at=new Date().toISOString();
 const created=await repo.run("INSERT INTO members(workspace,email,name,profile,created,updated) VALUES(?,?,?,'admin',?,?)",'admin@example.invalid','Admin',at,at);
 const activation=await issueInvitation(repo,created.meta.last_row_id,null);
 assert.notEqual((await repo.one('SELECT token_hash FROM invitations WHERE workspace=?')).token_hash,activation.token);
 let token='';
 async function call(path,{method='GET',body,status=200,auth=true,origin='https://prod.test',headers={}}={}){
  const r=await api(new Request('https://prod.test/api/v1/'+path,{method,headers:{'content-type':'application/json',origin,...(auth&&token?{cookie:token}:{}),...headers},body:body?JSON.stringify(body):undefined}),runtime);
  const data=await r.json();assert.equal(r.status,status,JSON.stringify(data));return {data,cookie:r.headers.get('set-cookie')};
 }
 await call('me',{auth:false,status:401,headers:{'oai-authenticated-user-id':'fake','x-helpdesk-portal':'service','x-helpdesk-demo-profile':'admin'}});
 const password='test-long-password-123!';
 await call('auth/activate',{method:'POST',body:{token:activation.token,password}});
 await call('auth/activate',{method:'POST',body:{token:activation.token,password},status:400});
 const member=await repo.one('SELECT password_hash FROM members WHERE workspace=? AND id=?',created.meta.last_row_id);assert.notEqual(member.password_hash,password);
 const login=await call('auth/login',{method:'POST',auth:false,body:{email:'admin@example.invalid',password}});assert.match(login.cookie,/HttpOnly; Secure; SameSite=Strict/);token=login.cookie.split(';')[0];
 assert.equal((await call('me')).data.profile,'admin');
 assert.equal((await call('me',{headers:{'x-helpdesk-portal':'customer','x-helpdesk-demo-profile':'client'}})).data.profile,'admin');
 await call('organizations',{method:'POST',body:{name:'Client'},status:403,origin:'https://foreign.test'});
 await call('organizations',{method:'POST',body:{name:'Client'},status:201});const org=(await call('organizations')).data[0];
 const client=(await call('members',{method:'POST',status:201,body:{name:'Client',email:'client@example.invalid',profile:'client',organization_id:org.id,team_ids:[],active:true}})).data;
 const invite=(await call('members/'+client.id+'/invite',{method:'POST',body:{},status:201})).data;
 await call('auth/activate',{method:'POST',body:{token:invite.token,password:'client-password-123!'},auth:false});
 const loginClient=await call('auth/login',{method:'POST',auth:false,body:{email:'client@example.invalid',password:'client-password-123!'}});const adminToken=token,clientToken=loginClient.cookie.split(';')[0];token=clientToken;
 assert.equal((await call('me',{headers:{'x-helpdesk-demo-profile':'admin'}})).data.profile,'client');
 await call('members',{status:403});
 const ticket=(await call('tickets',{method:'POST',status:201,body:{type:'Инцидент',subject:'Client ticket',description:'Actual ticket'}})).data;
 assert.equal(ticket.org,'Client');assert.ok(!('workspace' in ticket));
 token=adminToken;
 await call('members/'+client.id,{method:'PATCH',body:{name:'Client',email:'client@example.invalid',profile:'client',organization_id:org.id,team_ids:[],active:false}});
 token=clientToken;await call('me',{status:401});
 token=adminToken;await call('auth/logout',{method:'POST',body:{}});await call('me',{status:401});
 db.close();
});
test('concurrent updates are optimistic and create just one history record',async()=>{
 const ticket=await preview('tickets',{method:'POST',body:{type:'Инцидент',subject:'Race test',description:'Demos only'},status:201});
 const path='https://demo.test/api/v1/tickets/'+ticket.id;
 const build=()=>new Request(path,{method:'PATCH',headers:{'oai-authenticated-user-id':'preview-owner','x-helpdesk-portal':'service','content-type':'application/json'},body:JSON.stringify({status:'В работе',version:ticket.version})});
 const responses=await Promise.all([api(build(),env),api(build(),env)]);
 assert.deepEqual(responses.map(x=>x.status).sort(),[200,409]);
 const t=await preview('tickets/'+ticket.id);assert.equal(t.audit.filter(x=>x.action==='Изменение').length,1);
});
test('preview allows same-origin proxy route only; cross-site writes denied',async()=>{
 const req=new Request('https://internal.test/api/v1/tickets',{method:'POST',headers:{'oai-authenticated-user-id':'preview-owner','x-helpdesk-portal':'service','content-type':'application/json',origin:'https://demo.test','sec-fetch-site':'cross-site'},body:JSON.stringify({type:'Инцидент',subject:'Forbidden',description:'Demos only'})});
 assert.equal((await api(req,env)).status,403);
 const same=new Request('https://internal.test/api/v1/tickets',{method:'POST',headers:{'oai-authenticated-user-id':'preview-owner','x-helpdesk-portal':'service','content-type':'application/json',origin:'https://demo.test','sec-fetch-site':'same-origin'},body:JSON.stringify({type:'Инцидент',subject:'Allowed',description:'Demos only'})});
 assert.equal((await api(same,env)).status,201);
});
