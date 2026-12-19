import {randomBytes,scrypt as scryptCallback,timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
const scrypt=promisify(scryptCallback),options={N:1<<15,r:8,p:3,maxmem:64*1024*1024};
export async function hashPassword(password){
 const salt=randomBytes(16),hash=await scrypt(password,salt,32,options);
 return 'scrypt-v1:'+salt.toString('hex')+':'+hash.toString('hex');
}
export async function verifyPassword(password,encoded){
 const [kind,s,h]=String(encoded||'').split(':');
 const valid=kind==='scrypt-v1'&&/^[0-9a-f]{32}$/.test(s||'')&&/^[0-9a-f]{64}$/.test(h||'');
 const salt=valid?Buffer.from(s,'hex'):Buffer.alloc(16),expected=valid?Buffer.from(h,'hex'):Buffer.alloc(32);
 const hash=await scrypt(password,salt,32,options);
 return timingSafeEqual(hash,expected)&&valid;
}
