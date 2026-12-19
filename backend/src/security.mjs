import {randomBytes,scryptSync,timingSafeEqual} from 'node:crypto';
export function hashPassword(p,salt=randomBytes(16).toString('hex')){return salt+':'+scryptSync(p,salt,64).toString('hex');}
export function verify(p,h){const [salt]=h.split(':');return timingSafeEqual(Buffer.from(hashPassword(p,salt)),Buffer.from(h));}
export function visible(t,u){return u.role==='staff'||t.owner===u.id;}
export function project(t,u){return u.role==='staff'?t:{...t,messages:t.messages.filter(m=>!m.internal),history:undefined};}
export function sessions(){const map=new Map();return {create(u){const token=randomBytes(32).toString('hex');map.set(token,{u,expires:Date.now()+8*3600000});return token;},get(token){const s=map.get(token);if(!s||s.expires<Date.now()){map.delete(token);return null;}return s.u;},delete(token){map.delete(token);}};}
