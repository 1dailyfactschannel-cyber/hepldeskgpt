import {createServer} from 'node:http';
import {mkdirSync} from 'node:fs';
import {localDb} from './local-db.js';
import {hashPassword,verifyPassword} from './password.js';
import app from '../dist/server/index.js';
const args=process.argv.slice(2);
const arg=(name,def)=>{const i=args.indexOf(name);return i>=0&&args[i+1]?args[i+1]:def;};
const production=process.env.HELPDESK_MODE==='production';
const host=arg('--host','127.0.0.1'),port=Number(arg('--port','8080'));
const origin=new URL(process.env.HELPDESK_PUBLIC_ORIGIN||(production?'https://localhost:8443':'http://127.0.0.1:'+port));
if(production&&(origin.protocol!=='https:'||host!=='127.0.0.1'))throw Error('Рабочий режим требует HTTPS reverse proxy и локального bind 127.0.0.1');
mkdirSync('data',{recursive:true});
const db=localDb(production?(process.env.HELPDESK_DB_PATH||'data/production.sqlite'):(host==='127.0.0.1'?'data/helpdesk.sqlite':':memory:'));
const runtime=production?{DB:db,MODE:'production',WORKSPACE_ID:process.env.HELPDESK_WORKSPACE_ID||'helpdesk-production',PUBLIC_ORIGIN:origin.origin,AUTH:{hashPassword,verifyPassword}}:{DB:db,MODE:'preview'};
createServer(async(req,res)=>{try{
 const chunks=[];let bytes=0;
 for await(const chunk of req){bytes+=chunk.length;if(bytes>128000){res.writeHead(413);res.end('Request too large');return;}chunks.push(chunk);}
 const headers=new Headers(req.headers);
 // Never accept platform identity headers from a standalone HTTP client.
 for(const k of [...headers.keys()])if(k.startsWith('oai-authenticated-'))headers.delete(k);
 if(!production)headers.set('oai-authenticated-user-id','local-demo-owner');
 const url=production?origin.origin+req.url:'http://127.0.0.1:'+port+req.url;
 const response=await app.fetch(new Request(url,{method:req.method,headers,body:['GET','HEAD'].includes(req.method)?undefined:Buffer.concat(chunks)}),runtime);
 res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
}catch{res.writeHead(500);res.end('Ошибка локального сервера');}}).listen(port,host,()=>console.log('Helpdesk '+(production?'production (behind HTTPS proxy)':'demo')+': http://'+host+':'+port));
