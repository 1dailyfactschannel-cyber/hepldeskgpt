import {fail,nowISO} from '../core/domain.js';
import {Repository} from './database.js';
import {demoActor,memberActor,memberEmail,findMember,accessAuditOp} from './members.js';
import {requirePermission} from '../core/access.js';

export const randomToken=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
export async function tokenHash(value){
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
 return Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');
}
const tokenValid=t=>typeof t==='string'&&/^[a-f0-9]{64}$/.test(t);
const sessionToken=req=>req.headers.get('cookie')?.split(';').map(x=>x.trim()).find(x=>x.startsWith('hd_session='))?.slice(11);
const cookie=(token,maxAge)=>'hd_session='+token+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+maxAge;
const expiry=hours=>new Date(Date.now()+hours*3600000).toISOString();
const authResponse=(data,status=200,token=null,maxAge=43200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...(token!==null?{'Set-Cookie':cookie(token,maxAge)}:{})}});
export async function resolveActor(req,env){
 if(!env.DB)fail('Хранилище недоступно',503);
 if(env.MODE==='preview'){
   const identity=req.headers.get('oai-authenticated-user-id');
   if(!identity)fail('Требуется вход в систему',401);
   const repo=new Repository(env.DB,identity);
   if(env.WORKSPACE_ID&&identity===env.WORKSPACE_ID)fail('Демонстрационная среда не может открыть рабочее пространство',403);
   return {repo,actor:await demoActor(repo,req)};
 }
 // Self-hosted mode only trusts a server-issued session. Portal headers have no authority.
 if(env.MODE!=='production'||!env.WORKSPACE_ID)fail('Режим авторизации не настроен',503);
 const token=sessionToken(req);if(!tokenValid(token))fail('Требуется вход в систему',401);
 const repo=new Repository(env.DB,env.WORKSPACE_ID);
 const s=await repo.one('SELECT member_id FROM sessions WHERE workspace=? AND token_hash=? AND expires>?',await tokenHash(token),nowISO());
 if(!s)fail('Сессия истекла. Войдите снова.',401);
 const m=await findMember(repo,s.member_id);
 if(!m?.active||m.demo||!m.password_hash)fail('Учётная запись недоступна',403);
 return {repo,actor:await memberActor(repo,m,false)};
}
export async function issueInvitation(repo,memberId,actorId){
 const target=await findMember(repo,memberId);
 if(!target||!target.active||target.demo)fail('Учетная запись недоступна для активации',409);
 const token=randomToken(),hash=await tokenHash(token),at=nowISO();
 const expires=expiry(24);
 await repo.batch([
  ['DELETE FROM invitations WHERE workspace=? AND member_id=?',memberId],
  ['INSERT INTO invitations(workspace,token_hash,member_id,created,expires) VALUES(?,?,?,?,?)',hash,memberId,at,expires],
  accessAuditOp(actorId,'Приглашение',memberId,'Одноразовая ссылка создана',at)
 ]);
 return {token,expires};
}
export function checkMutationOrigin(req,env){
 if(['GET','HEAD'].includes(req.method))return;
 const origin=req.headers.get('origin');
 const expected=env.PUBLIC_ORIGIN||new URL(req.url).origin;
 const site=req.headers.get('sec-fetch-site');
 if(site==='cross-site'||site==='same-site')fail('Запрос с другого источника запрещён',403);
 // Private preview may run behind a platform reverse proxy that rewrites the request URL.
 // Browser-controlled same-origin Fetch Metadata confirms the origin in this mode only.
 if(env.MODE==='preview'&&site==='same-origin')return;
 if(origin&&origin!==expected)fail('Запрос с другого источника запрещён',403);
}
async function authBody(req){
 if(!req.headers.get('content-type')?.includes('application/json'))fail('Ожидается JSON',415);
 const raw=await req.text();if(raw.length>4000)fail('Слишком большой запрос',413);
 try{const d=JSON.parse(raw);if(!d||Array.isArray(d)||typeof d!=='object')throw Error();return d;}catch{fail('Некорректный JSON');}
}
function validPassword(password,activation=false){
 if(typeof password!=='string'||password.length>128||password.length<(activation?12:1))fail(activation?'Пароль: от 12 до 128 символов':'Неверный email или пароль',activation?400:401);
 return password;
}
async function rateCheck(repo,email){
 const now=Date.now(),windowStart=now-15*60000;
 // Single conditional upsert prevents parallel attempts from bypassing the counter.
 const reserve=async (key,limit)=>{
   const r=await repo.run('INSERT INTO login_attempts(workspace,email,window_start,failures) VALUES(?1,?2,?3,1) ON CONFLICT(workspace,email) DO UPDATE SET window_start=CASE WHEN window_start<?4 THEN ?3 ELSE window_start END,failures=CASE WHEN window_start<?4 THEN 1 ELSE failures+1 END WHERE window_start<?4 OR failures<?5',key,now,windowStart,limit);
   if(!r.meta.changes)fail('Слишком много попыток. Повторите позднее.',429);
 };
 await reserve('!workspace',120);await reserve(email,8);
}
async function newSession(repo,id){
 const token=randomToken(),hash=await tokenHash(token),at=nowISO();
 await repo.batch([['DELETE FROM sessions WHERE workspace=? AND expires<=?',at],['INSERT INTO sessions(workspace,token_hash,member_id,created,expires) VALUES(?,?,?,?,?)',hash,id,at,expiry(12)]]);
 return token;
}
export async function handleAuth(req,env,action){
 if(action==='context'&&req.method==='GET'){
  return authResponse({mode:env.MODE==='preview'?'preview':'production'});
 }
 if(env.MODE==='preview')fail('В демонстрационной среде используется вход через ChatGPT',403);
 if(env.MODE!=='production'||!env.AUTH||!env.WORKSPACE_ID||!env.DB)fail('Авторизация не настроена',503);
 if(req.method!=='POST')fail('Метод не поддерживается',405);
 const repo=new Repository(env.DB,env.WORKSPACE_ID),d=await authBody(req);
 if(action==='login'){
  const email=memberEmail(d.email),password=validPassword(d.password);
  await rateCheck(repo,email);
  const m=await repo.one('SELECT * FROM members WHERE workspace=? AND email=?',email);
  // Run the same password derivation for unknown/disabled users.
  const verified=await env.AUTH.verifyPassword(password,m?.password_hash);
  if(!verified||!m?.active||m.demo)fail('Неверный email или пароль',401);
  const token=await newSession(repo,m.id);
  await repo.batch([['DELETE FROM login_attempts WHERE workspace=? AND email=?',email],accessAuditOp(m.id,'Вход',m.id,'')]);
  return authResponse({ok:true},200,token);
 }
 if(action==='activate'){
  const token=d.token,password=validPassword(d.password,true);
  if(!tokenValid(token))fail('Приглашение недействительно или истекло',400);
  const hash=await tokenHash(token);
  await rateCheck(repo,'!activate');
  const invitation=await repo.one('SELECT i.*,m.active,m.demo FROM invitations i JOIN members m ON m.id=i.member_id AND m.workspace=i.workspace WHERE i.workspace=? AND i.token_hash=? AND i.consumed IS NULL AND i.expires>?',hash,nowISO());
  if(!invitation||!invitation.active||invitation.demo)fail('Приглашение недействительно или истекло',400);
  const passwordHash=await env.AUTH.hashPassword(password),at=nowISO(),mutation=randomToken();
  // Unique consumption marker couples credential update and revocation atomically.
  const marker=at+'|'+mutation;
  const ops=[
   ['UPDATE invitations SET consumed=?2 WHERE workspace=?1 AND token_hash=?3 AND consumed IS NULL AND expires>?4 AND EXISTS(SELECT 1 FROM members m WHERE m.workspace=?1 AND m.id=invitations.member_id AND m.active=1 AND m.demo=0)',marker,hash,at],
   ['UPDATE members SET password_hash=?2,updated=?3 WHERE workspace=?1 AND id=?4 AND EXISTS(SELECT 1 FROM invitations WHERE workspace=?1 AND member_id=?4 AND token_hash=?5 AND consumed=?6)',passwordHash,at,invitation.member_id,hash,marker],
   ['DELETE FROM sessions WHERE workspace=?1 AND member_id=?2 AND EXISTS(SELECT 1 FROM invitations WHERE workspace=?1 AND member_id=?2 AND token_hash=?3 AND consumed=?4)',invitation.member_id,hash,marker]
  ];
  const result=await repo.batch(ops);
  if(!result[0].meta.changes||!result[1].meta.changes)fail('Приглашение недействительно или истекло',409);
  await repo.run(...accessAuditOp(invitation.member_id,'Активация',invitation.member_id,''));
  return authResponse({ok:true},200,'',0);
 }
 if(action==='logout'){
  const {actor}=await resolveActor(req,env);
  const token=sessionToken(req);
  await repo.batch([['DELETE FROM sessions WHERE workspace=? AND token_hash=?',await tokenHash(token)],accessAuditOp(actor.id,'Выход',actor.id,'')]);
  return authResponse({ok:true},200,'',0);
 }
 fail('Маршрут не найден',404);
}
