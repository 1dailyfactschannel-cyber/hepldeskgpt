import {api} from '../server/api.js';
export default {async fetch(request,env){
  const path=new URL(request.url).pathname;
  if(path.startsWith('/api/v1/'))return api(request,{...env,MODE:env.MODE||'preview'});
  const file=ASSETS[path]||(['/', '/service','/customer','/login','/activate'].includes(path)?ASSETS['/index.html']:null);
  if(!file)return new Response('Not found',{status:404});
  return new Response(file.body,{headers:{'Content-Type':file.type+'; charset=utf-8','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'self' https://chatgpt.com https://*.chatgpt.com"}});
}};
