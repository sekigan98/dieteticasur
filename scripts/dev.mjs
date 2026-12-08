// Entorno local completo: Next.js + las mismas funciones, persistencia local aislada.
import http from 'node:http';
import { spawn } from 'node:child_process';
import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { createHandler } from '../netlify/functions/sur-api.mjs';
try { const text=await readFile('.env.local','utf8'); for(const line of text.split('\n')){const m=line.match(/^([A-Z_]+)=(.*)$/);if(m&&!process.env[m[1]])process.env[m[1]]=m[2].trim().replace(/^['"]|['"]$/g,'');} }catch{}
const portArg=process.argv.indexOf('--port');
const port=Number(portArg>=0?process.argv[portArg+1]:(process.env.PORT||3000)),nextPort=port+1;
await mkdir('.local-data',{recursive:true});
const queues=new Map();
function localStore(name){
  const pathFor=key=>`.local-data/${name}-${createHash('sha256').update(key).digest('hex')}.json`;
  async function entry(key){try{return JSON.parse(await readFile(pathFor(key),'utf8'));}catch(e){if(e.code==='ENOENT')return null;throw e;}}
  return {
    async get(key){const e=await entry(key);return e?.data??null;},
    async getWithMetadata(key,options={}){const e=await entry(key);if(!e)return null;return {...e,data:options.type==='arrayBuffer'?Uint8Array.from(Buffer.from(e.data,'base64')).buffer:e.data};},
    async setJSON(key,data,options={}){
      const qkey=name+':'+key,prior=queues.get(qkey)||Promise.resolve();let unlock;const tail=new Promise(r=>unlock=r);queues.set(qkey,tail);await prior;
      try{const old=await entry(key);if((options.onlyIfNew&&old)||(options.onlyIfMatch&&old?.etag!==options.onlyIfMatch))return{modified:false};const etag=randomUUID();const temp=pathFor(key)+'.tmp';await writeFile(temp,JSON.stringify({data,etag,metadata:options.metadata||{}}));await rename(temp,pathFor(key));return{modified:true,etag};}
      finally{unlock();if(queues.get(qkey)===tail)queues.delete(qkey);}
    },
    async set(key,bytes,options={}){return this.setJSON(key,Buffer.from(bytes).toString('base64'),options);}
  };
}
const stores={fiscal:localStore('fiscal'),finance:localStore('finance'),catalog:localStore('catalog'),security:localStore('security'),images:localStore('images')};
const api=createHandler(()=>stores);
const child=spawn(process.execPath,['node_modules/next/dist/bin/next','dev','--hostname','127.0.0.1','--port',String(nextPort)],{stdio:'inherit',env:process.env});
const server=http.createServer(async(req,res)=>{
  if(req.url.startsWith('/api/')){
    try{const chunks=[];let size=0;for await(const c of req){size+=c.length;if(size>3100000){res.writeHead(413);res.end('{"error":"Datos demasiado grandes."}');return;}chunks.push(c);}
      const request=new Request(`http://${req.headers.host}${req.url}`,{method:req.method,headers:req.headers,...(!['GET','HEAD'].includes(req.method)?{body:Buffer.concat(chunks)}:{})});
      const result=await api(request,{ip:req.socket.remoteAddress||'local'});res.writeHead(result.status,Object.fromEntries(result.headers));res.end(Buffer.from(await result.arrayBuffer()));
    }catch(e){console.error(e.message);res.writeHead(500,{'Content-Type':'application/json'});res.end('{"error":"Error de desarrollo."}');}return;
  }
  const proxy=http.request({hostname:'127.0.0.1',port:nextPort,path:req.url,method:req.method,headers:req.headers},r=>{res.writeHead(r.statusCode,r.headers);r.pipe(res)});proxy.on('error',()=>{res.writeHead(503);res.end('Iniciando Next.js. Actualizá en unos segundos.');});req.pipe(proxy);
});
server.on('upgrade',(req,socket,head)=>{const proxy=http.request({hostname:'127.0.0.1',port:nextPort,path:req.url,headers:req.headers});proxy.on('upgrade',(response,peer,peerHead)=>{socket.write('HTTP/1.1 101 Switching Protocols\r\n'+Object.entries(response.headers).map(([k,v])=>`${k}: ${v}`).join('\r\n')+'\r\n\r\n');if(peerHead.length)socket.write(peerHead);if(head.length)peer.write(head);peer.pipe(socket).pipe(peer);});proxy.on('error',()=>socket.destroy());proxy.end();});
server.listen(port,'0.0.0.0',()=>console.log(`Dietética Sur: http://localhost:${port}. Los datos locales quedan en .local-data y nunca se publican.`));
for(const event of ['SIGTERM','SIGINT'])process.on(event,()=>{child.kill(event);server.close();process.exit(0)});
child.on('exit',code=>{server.close();process.exit(code||0)});
