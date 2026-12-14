import {request as httpsRequest} from 'node:https';
import {DEFAULT_CIPHERS} from 'node:tls';

const endpoints=new Set(['https://servicios1.afip.gov.ar/wsfev1/service.asmx','https://wswhomo.afip.gov.ar/wsfev1/service.asmx']);
const operations=new Set(['FEParamGetPtosVenta','FECompUltimoAutorizado','FECompConsultar','FECAESolicitar']);
const namespace='http://ar.gov.afip.dif.FEV1/',maxBytes=1500000;
// Excluye DH de campo finito; conserva los cifrados restantes y el nivel de seguridad de Node.
const wsfeCiphers=DEFAULT_CIPHERS+':!kDHE';
const failure=code=>Object.assign(new Error('Falló la comunicación HTTPS con ARCA.'),{code});

// Transporte de las operaciones WSFE del sistema: HTTP/1.1 y validación TLS normal.
export function createArcaHttpsFetch(request=httpsRequest){
  return async function arcaHttpsFetch(url,options={}){
    const endpoint=new URL(url),headers=new Headers(options.headers),action=headers.get('SOAPAction')||'';
    const operation=action.replace(/^"|"$/g,'').slice(namespace.length);
    if(!endpoints.has(endpoint.href)||options.method!=='POST'||action!=='"'+namespace+operation+'"'||!operations.has(operation)||typeof options.body!=='string'||!options.body.includes('<'+operation+' '))throw failure('ARCA_HTTPS_NOT_ALLOWED');
    if(options.signal?.aborted)throw options.signal.reason||new DOMException('Consulta cancelada','AbortError');
    const payload=Buffer.from(options.body,'utf8');
    if(payload.length>250000)throw failure('ARCA_RESPONSE_TOO_LARGE');
    return new Promise((resolve,reject)=>{
      const req=request(endpoint,{
        method:'POST',agent:false,family:4,minVersion:'TLSv1.2',ciphers:wsfeCiphers,rejectUnauthorized:true,servername:endpoint.hostname,ALPNProtocols:['http/1.1'],signal:options.signal,
        headers:{'Content-Type':'text/xml; charset=utf-8','SOAPAction':action,'Content-Length':String(payload.length),'Accept-Encoding':'identity','Connection':'close'}
      },res=>{
        const chunks=[];let size=0;
        res.on('error',reject);
        res.on('aborted',()=>reject(failure('ECONNRESET')));
        if(Number(res.headers['content-length']||0)>maxBytes){reject(failure('ARCA_RESPONSE_TOO_LARGE'));res.destroy();return;}
        if(res.headers['content-encoding']&&res.headers['content-encoding']!=='identity'){reject(failure('ARCA_UNSUPPORTED_ENCODING'));res.destroy();return;}
        res.on('data',chunk=>{
          size+=chunk.length;
          if(size>maxBytes){reject(failure('ARCA_RESPONSE_TOO_LARGE'));res.destroy();return;}
          chunks.push(chunk);
        });
        res.on('end',()=>{
          if(res.complete===false){reject(failure('ECONNRESET'));return;}
          try{
            const status=res.statusCode||502,responseHeaders=new Headers();
            for(const [name,value]of Object.entries(res.headers))if(value!==undefined&&!['connection','transfer-encoding'].includes(name))responseHeaders.set(name,Array.isArray(value)?value.join(', '):String(value));
            resolve(new Response([204,205,304].includes(status)?null:Buffer.concat(chunks),{status,headers:responseHeaders}));
          }catch{reject(failure('ARCA_INVALID_RESPONSE'));}
        });
      });
      req.on('error',reject);
      req.end(payload);
    });
  };
}
export const arcaHttpsFetch=createArcaHttpsFetch();
