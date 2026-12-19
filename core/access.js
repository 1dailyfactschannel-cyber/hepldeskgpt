import {fail} from './domain.js';

export const PROFILES={
 admin:{name:'Администратор',role:'staff',scope:'all',permissions:['*']},
 manager:{name:'Руководитель',role:'staff',scope:'all',permissions:['ticket.read','ticket.create','ticket.update','ticket.assign','ticket.internal','ticket.audit','approval.read','approval.request','approval.decide','monitor.read','monitor.write','directory.read','knowledge.read','knowledge.write','catalog.read','catalog.write','policy.read','analytics.read']},
 agent:{name:'Оператор',role:'staff',scope:'team',permissions:['ticket.read','ticket.create','ticket.update','ticket.assign','ticket.internal','ticket.audit','directory.read','knowledge.read','catalog.read','approval.read','approval.request']},
 approver:{name:'Согласующий',role:'staff',scope:'approval',permissions:['ticket.read','approval.read','approval.decide','knowledge.read','catalog.read']},
 client_admin:{name:'Администратор клиента',role:'client',scope:'organization',permissions:['ticket.read','ticket.create','knowledge.read','catalog.read']},
 client:{name:'Клиент',role:'client',scope:'own',permissions:['ticket.read','ticket.create','knowledge.read','catalog.read']}
};
export function permission(actor,key){return !!actor?.permissions?.some(x=>x==='*'||x===key);}
export function requirePermission(actor,key){if(!permission(actor,key))fail('Недостаточно прав для этой операции',403);}
export function makeActor(member,teams=[],approvedTicketIds=[],demo=false){
 const profile=PROFILES[member.profile];if(!profile||!member.active)fail('Учётная запись отключена',403);
 return {id:member.id,email:member.email,name:member.name,organization_id:member.organization_id,org:member.org||'Сервисная служба',profile:member.profile,profileLabel:profile.name,role:profile.role,scope:profile.scope,permissions:profile.permissions,team_ids:teams.map(t=>t.team_id),approval_ticket_ids:approvedTicketIds,demo};
}
export function canAccessTicket(t,actor){
 if(!t||!permission(actor,'ticket.read'))return false;
 if(actor.scope==='all')return true;
 if(actor.scope==='team')return t.assignee_id===actor.id||actor.team_ids.includes(t.team_id)||(!t.team_id&&!t.assignee_id);
 if(actor.scope==='approval')return actor.approval_ticket_ids.includes(t.id);
 const clientType=['Инцидент','Запрос на обслуживание'].includes(t.type);
 if(!clientType||!actor.organization_id||t.organization_id!==actor.organization_id)return false;
 return actor.scope==='organization'||t.requester_id===actor.id;
}
export function canAssignTeam(actor,teamId){return actor.scope==='all'||(actor.scope==='team'&&(!teamId||actor.team_ids.includes(teamId)));}
export function accessPages(actor){
 const pages=['dashboard','my','notifications'];
 if(permission(actor,'ticket.read')&&actor.role==='staff')pages.push('tickets','incident','major','request','problem','change','release');
 if(permission(actor,'approval.read'))pages.push('approvals');
 if(permission(actor,'monitor.read'))pages.push('events');
 if(permission(actor,'catalog.read'))pages.push('catalog');
 if(permission(actor,'knowledge.read'))pages.push('knowledge');
 if(permission(actor,'analytics.read'))pages.push('analytics');
 if(permission(actor,'directory.read'))pages.push('organizations','teams');
 if(permission(actor,'policy.read'))pages.push('policies','calendars');
 if(permission(actor,'policy.write'))pages.push('rules');
 if(permission(actor,'members.manage'))pages.push('members','roles','access-audit');
 return pages;
}
export const publicActor=actor=>({...actor,approval_ticket_ids:undefined,pages:accessPages(actor)});
