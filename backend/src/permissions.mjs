// Legacy staff accounts retain administrator access; new staff can be scoped.
export const profiles=['admin','agent','manager'];
const management=new Set(['users','organizations','rules','integrations','calendars','ola']);
export function allowed(u,action,kind){if(u.role!=='staff')return false;const p=u.profile||'admin';if(!profiles.includes(p))return false;if(p==='admin')return true;if(action==='audit')return false;if(action==='analytics'||action==='approve')return p==='manager';if(action==='read')return !management.has(kind);if(action==='create')return !management.has(kind)&&kind!=='approvals'&&p==='manager';return false;}
