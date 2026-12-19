import {has,memberForm,loginView} from './access.js';
import {request} from './api.js';
import {escape as e,icon} from './ui.js';
import {shell,sections,dashboard,queue,detail,createForm,recordForm,sectionView,analytics,config} from './views.js';
const app=document.querySelector('#app');
const state={customer:location.pathname==='/customer',page:'dashboard',tickets:[],user:null,records:[],selected:null,detail:null,query:'',filterStatus:'',filterPriority:'',view:'table',collapsed:localStorage.getItem('hd.collapsed')==='yes',modal:null,directory:{organizations:[],teams:[],members:[]}};
const queuePages=['tickets','my','incident','major','request','problem','change','release'];
const recordPages=['approvals','events','catalog','knowledge','organizations','teams','policies','calendars','rules','notifications','members','roles','access-audit'];
let noticeTimer;
function notify(message,error=false){
 document.querySelector('.toast')?.remove();const el=document.createElement('div');el.className='toast '+(error?'error':'success');el.textContent=message;document.body.appendChild(el);clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>el.remove(),5000);
}
function render(){
 let content=state.selected&&state.detail?detail(state,state.detail):state.page==='dashboard'?dashboard(state):queuePages.includes(state.page)?queue(state):state.page==='analytics'?analytics(state):sectionView(state);
 app.innerHTML=shell(state,content);
 if(state.modal){const m=state.modal;app.insertAdjacentHTML('beforeend',`<div class="overlay"><div class="modal" role="dialog" aria-modal="true" aria-label="${e(m.title)}"><div class="modal-head"><h2>${e(m.title)}</h2><button class="icon-btn" data-action="close" aria-label="Закрыть">${icon('close',22)}</button></div><div class="modal-body">${m.kind==='create'?createForm(state,m.service):m.kind==='member'?memberForm(state,m.row):m.kind==='invite'?`<p>Ссылка действует 24 часа и используется один раз.</p><input readonly id="invite-link" value="${e(m.link)}"><div class="form-footer"><button type="button" data-action="copy-invite">Копировать ссылку</button><button type="button" data-action="close">Закрыть</button></div>`:recordForm(state.page,m.row)}</div></div></div>`);}
}
async function refresh(){
 state.tickets=await request('tickets');
 if(has(state,'directory.read'))state.directory=await request('directory');
 if(state.selected)state.detail=await request('tickets/'+state.selected);
 if(recordPages.includes(state.page)&&!state.selected)state.records=await request(state.page);
 render();
}
async function go(page){if(!state.user.pages.includes(page))return;state.page=page;state.selected=null;state.detail=null;state.query='';state.filterStatus='';state.filterPriority='';state.modal=null;await refresh();window.scrollTo(0,0);}
async function openTicket(id){state.selected=Number(id);state.detail=await request('tickets/'+id);render();window.scrollTo(0,0);}
function modal(kind,row){state.modal=kind==='create'?{kind,title:'Новая заявка',service:row}:{kind,title:row?'Редактирование':'Новая запись',row};render();document.querySelector('.modal input:not([type=hidden])')?.focus();}
function csv(){const quote=v=>'"'+String(v??'').replace(/"/g,'""')+'"';const lines=[['Номер','Тема','Тип','Статус','Приоритет','Организация','Исполнитель'],...state.tickets.map(t=>[t.id,t.subject,t.type,t.status,t.priority,t.org,t.assignee])];const u=URL.createObjectURL(new Blob(['\ufeff'+lines.map(r=>r.map(quote).join(';')).join('\n')],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=u;a.download='helpdesk-report.csv';a.click();URL.revokeObjectURL(u);}
app.addEventListener('click',async ev=>{
 const b=ev.target.closest('button,[data-ticket]');if(!b)return;
 try{
  if(b.dataset.page)return await go(b.dataset.page);
  if(b.dataset.ticket)return await openTicket(b.dataset.ticket);
  if(b.dataset.view){state.view=b.dataset.view;render();return;}
  if(b.dataset.memberEdit!==undefined){state.modal={kind:'member',title:'Редактирование пользователя',row:state.records.find(r=>r.id===Number(b.dataset.memberEdit))};return render();}
  if(b.dataset.invite){const result=await request('members/'+b.dataset.invite+'/invite','POST',{});state.modal={kind:'invite',title:'Приглашение',link:location.origin+'/activate#'+result.token};return render();}
  if(b.dataset.service)return modal('create',state.records.find(r=>r.id===Number(b.dataset.service)));
  if(b.dataset.edit!==undefined){const row=state.page==='policies'?state.records[Number(b.dataset.edit)]:state.records.find(r=>r.id===Number(b.dataset.edit));return modal('record',row);}
  if(b.dataset.decision){await request('approvals/'+b.dataset.record,'POST',{status:b.dataset.decision});notify('Решение сохранено');return refresh();}
  if(b.dataset.event){const t=await request('events/'+b.dataset.event+'/incident','POST',{});notify('Инцидент создан');await refresh();return openTicket(t.id);}
  if(b.dataset.read){await request('notifications/'+b.dataset.read,'POST',{});return refresh();}
  switch(b.dataset.action){
   case 'create':return modal('create');
   case 'member':state.modal={kind:'member',title:'Новый пользователь',row:{}};return render();
   case 'copy-invite':await navigator.clipboard.writeText(state.modal.link);return notify('Ссылка скопирована');
   case 'logout':await request('auth/logout','POST',{});location.href='/login';return;
   case 'record':return modal('record');
   case 'close':state.modal=null;return render();
   case 'collapse':state.collapsed=!state.collapsed;localStorage.setItem('hd.collapsed',state.collapsed?'yes':'no');return render();
   case 'back':state.selected=null;state.detail=null;return refresh();
   case 'export':return csv();
  }
 }catch(err){notify(err.message,true);}
});
app.addEventListener('input',ev=>{if(ev.target.id==='query'){state.query=ev.target.value;const pos=ev.target.selectionStart;render();const i=document.querySelector('#query');i.focus();i.setSelectionRange(pos,pos);}});
app.addEventListener('change',ev=>{if(ev.target.name==='team_id'){
 const form=ev.target.form,assignee=form?.elements.assignee_id;
 if(assignee){const team=Number(ev.target.value);for(const opt of assignee.options){const member=state.directory.members.find(m=>m.id===Number(opt.value));opt.disabled=!!(team&&opt.value&&(!member||!member.team_ids.includes(team)));}if(assignee.selectedOptions[0]?.disabled)assignee.value='';}
 }if(ev.target.id==='demo-profile'){sessionStorage.setItem('hd.profile.'+(state.customer?'customer':'service'),ev.target.value);location.reload();return;}if(ev.target.id==='status-filter'){state.filterStatus=ev.target.value;render();}if(ev.target.id==='priority-filter'){state.filterPriority=ev.target.value;render();}});
app.addEventListener('submit',async ev=>{
 ev.preventDefault();const f=ev.target,d=Object.fromEntries(new FormData(f)),submit=f.querySelector('button.primary,button:not([type])');
 if(submit)submit.disabled=true;
 try{
  if(f.id==='login'){await request('auth/login','POST',d);const me=await request('me');location.href=me.role==='client'?'/customer':'/service';return;}
  if(f.id==='activate'){if(d.password!==d.confirm)throw Error('Пароли не совпадают');await request('auth/activate','POST',{token:location.hash.slice(1),password:d.password});location.href='/login';return;}
  if(f.id==='member-form'){d.team_ids=new FormData(f).getAll('team_ids');d.active=f.elements.active.checked;const row=state.modal.row;await request('members'+(row.id?'/'+row.id:''),row.id?'PATCH':'POST',d);state.modal=null;notify('Учётная запись сохранена');await refresh();return;}
  if(f.id==='create'){d.major=f.elements.major?.checked||false;const t=await request('tickets','POST',d);state.modal=null;state.page=state.customer?'my':'tickets';await refresh();if(state.tickets.some(row=>row.id===t.id))await openTicket(t.id);notify('Заявка создана');return;}
  if(f.id==='reply'){d.internal=f.elements.internal?.checked||false;await request('tickets/'+state.selected+'/messages','POST',d);notify('Сообщение отправлено');}
  if(f.id==='update'){if(f.elements.major)d.major=f.elements.major.checked;if(String(d.team_id||'')===String(state.detail.team_id||''))delete d.team_id;if(String(d.assignee_id||'')===String(state.detail.assignee_id||''))delete d.assignee_id;d.version=state.detail.version;await request('tickets/'+state.selected,'PATCH',d);notify('Изменения сохранены');}
  if(f.id==='approval'){await request('tickets/'+state.selected+'/approval','POST',d);notify('Согласование запрошено');}
  if(f.id==='record'){
   for(const [key,,kind] of config[state.page].fields)if(kind==='checkbox')d[key]=f.elements[key].checked;
   const row=state.modal.row,path=state.page+(row&&state.page!=='policies'?'/'+row.id:'');
   await request(path,row?'PATCH':'POST',d);state.modal=null;notify('Запись сохранена');
  }
  await refresh();
 }catch(err){notify(err.message,true);if(submit)submit.disabled=false;}
});
document.addEventListener('keydown',ev=>{if(ev.key==='Escape'&&state.modal){state.modal=null;render();}if(ev.key==='Enter'&&ev.target.matches('tr[data-ticket]'))openTicket(ev.target.dataset.ticket).catch(err=>notify(err.message,true));});
async function start(){
 try{
  const path=location.pathname;
  if(path==='/activate'||path==='/login'){app.innerHTML=loginView(path==='/activate');return;}
  state.user=await request('me');
  if(!state.user.demo&&(state.user.role==='client')!==state.customer){location.replace(state.user.role==='client'?'/customer':'/service');return;}
  await refresh();
 }catch(err){
  if(err.status===401){location.replace('/login');return;}
  app.innerHTML=`<div class="fatal"><h1>Helpdesk</h1><p>${e(err.message)}</p><button class="primary" id="retry">Повторить</button></div>`;document.querySelector('#retry').onclick=start;
 }
}
start();
