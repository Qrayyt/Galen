import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const root=dirname(fileURLToPath(import.meta.url));
const port=Number(process.env.GALEN_WEB_PORT || 3971);
const base=process.env.GALEN_UPSTREAM_BASE_URL?.replace(/\/+$/, '');
const key=process.env.GALEN_UPSTREAM_API_KEY;
const model=process.env.GALEN_UPSTREAM_MODEL;
if (!base || !key || !model) throw new Error('Missing upstream configuration');
const upstream=new URL(base);
if (!['http:','https:'].includes(upstream.protocol) || upstream.username || upstream.password || upstream.search || upstream.hash) throw new Error('Invalid upstream URL');
const assets=new Map([['/app/',['index.html','text/html']],['/app/app.js',['app.js','text/javascript']],['/app/style.css',['style.css','text/css']]]);
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",'Referrer-Policy':'no-referrer'};
function json(res, status, value){res.writeHead(status,{...headers,'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(value));}
async function body(req){let size=0;const chunks=[];for await(const chunk of req){size+=chunk.length;if(size>512*1024)throw new Error('too_large');chunks.push(chunk);}return JSON.parse(Buffer.concat(chunks).toString('utf8'));}
let active=0;
const server=http.createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  try {
    if(req.method==='GET' && assets.has(path)){const [name,type]=assets.get(path);res.writeHead(200,{...headers,'Content-Type':type+'; charset=utf-8'});res.end(await readFile(join(root,'public',name)));return;}
    if(req.method==='GET' && path==='/app/api/config'){return json(res,200,{model});}
    if(req.method!=='POST' || path!=='/app/api/chat')return json(res,404,{error:'Not found'});
    if(req.headers['x-galen-request']!=='1' || !/^application\/json(?:;|$)/i.test(req.headers['content-type']||'') || (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site']!=='same-origin'))return json(res,403,{error:'Request forbidden'});
    if(active>=2)return json(res,429,{error:'All generation slots are busy'});
    let input;try{input=await body(req);}catch{return json(res,400,{error:'Invalid or oversized request'});}
    if(!Array.isArray(input?.messages)||input.messages.length<1||input.messages.length>300||input.messages.some(m=>!m||!['user','assistant'].includes(m.role)||typeof m.content!=='string'||!m.content.trim()))return json(res,400,{error:'Invalid messages'});
    if(input.messages.at(-1).role!=='user')return json(res,400,{error:'Last message must be from the user'});
    if(active>=2)return json(res,429,{error:'All generation slots are busy'});
    active++;
    const abort=new AbortController();
    const timeout=setTimeout(()=>abort.abort(),300000);
    const cancel=()=>{if(!res.writableEnded)abort.abort();};
    res.on('close',cancel);
    try{
      const response=await fetch(base+'/chat/completions',{method:'POST',redirect:'error',headers:{'Authorization':'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({model,messages:input.messages.map(({role,content})=>({role,content})),stream:true,max_tokens:4096}),signal:abort.signal});
      if(!response.ok||!response.body)return json(res,response.status===429?429:502,{error:'Model unavailable or context limit exceeded'});
      if(!(response.headers.get('content-type')||'').includes('text/event-stream'))return json(res,502,{error:'Unexpected model response'});
      res.writeHead(200,{...headers,'Content-Type':'text/event-stream; charset=utf-8','X-Accel-Buffering':'no'});
      await pipeline(Readable.fromWeb(response.body),res);
    }catch{if(!res.headersSent)json(res,502,{error:'Office model is not reachable'});else if(!res.writableEnded)res.destroy();}
    finally{active--;clearTimeout(timeout);res.off('close',cancel);}
  }catch{if(!res.headersSent)json(res,500,{error:'Internal error'});else res.destroy();}
});
server.requestTimeout=30000;
server.listen(port,'127.0.0.1',()=>console.log('Galen office web ready on loopback'));
