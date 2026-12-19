import {mkdir,rm,readdir,readFile,writeFile,cp} from 'node:fs/promises';
const dist=new URL('../dist/',import.meta.url),root=new URL('../',import.meta.url);
await rm(dist,{recursive:true,force:true});await mkdir(new URL('server/',dist),{recursive:true});await mkdir(new URL('.openai/',dist),{recursive:true});
const assets={};
for(const name of await readdir(new URL('frontend/',root))){if(!/\.(html|css|js)$/.test(name))continue;assets['/'+name]={type:{html:'text/html',css:'text/css',js:'text/javascript'}[name.split('.').pop()],body:await readFile(new URL('frontend/'+name,root),'utf8')};}
const parts=['const ASSETS='+JSON.stringify(assets)+';'];
for(const name of ['core/calendar.js','core/domain.js','core/access.js','server/database.js','server/members.js','server/auth.js','server/tickets.js','server/api.js','worker/index.js']){
 let src=await readFile(new URL(name,root),'utf8');src=src.replace(/^import .*;\s*$/gm,'').replace(/^export (?!default)/gm,'');parts.push('// '+name+'\n'+src);
}
await writeFile(new URL('server/index.js',dist),parts.join('\n'));
await cp(new URL('.openai/hosting.json',root),new URL('.openai/hosting.json',dist));await cp(new URL('drizzle/',root),new URL('.openai/drizzle/',dist),{recursive:true});
