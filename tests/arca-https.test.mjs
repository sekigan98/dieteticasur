import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {PassThrough} from 'node:stream';
import {DEFAULT_CIPHERS} from 'node:tls';
import {execFileSync} from 'node:child_process';
import {createArcaHttpsFetch} from '../lib/server/arca-https.mjs';

const endpoint='https://servicios1.afip.gov.ar/wsfev1/service.asmx',method='FEParamGetPtosVenta',action='"http://ar.gov.afip.dif.FEV1/'+method+'"';
const payload='<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><FEParamGetPtosVenta xmlns="http://ar.gov.afip.dif.FEV1/"><Auth><Token>token-á</Token><Sign>firma</Sign><Cuit>20123456786</Cuit></Auth></FEParamGetPtosVenta></soap:Body></soap:Envelope>';
const options={method:'POST',body:payload,headers:{'Content-Type':'text/xml; charset=utf-8',SOAPAction:action}};
function fakeRequest({status=200,headers={'content-type':'text/xml'},body='<respuesta>OK</respuesta>',error,complete=true}={}){
 const calls=[];
 const request=(url,requestOptions,callback)=>{
  const req=new EventEmitter();req.end=bytes=>{
   calls.push({url,options:requestOptions,bytes});
   queueMicrotask(()=>{
    if(error){req.emit('error',error);return;}
    const res=new PassThrough();res.statusCode=status;res.headers=headers;res.complete=complete;callback(res);if(!res.destroyed)res.end(body);
   });
  };return req;
 };return{request,calls};
}
test('HTTPS usa una conexión nueva, valida TLS y envía una longitud UTF-8 exacta',async()=>{
 const fake=fakeRequest(),signal=new AbortController().signal,response=await createArcaHttpsFetch(fake.request)(endpoint,{...options,signal});
 assert.equal(await response.text(),'<respuesta>OK</respuesta>');assert.equal(response.status,200);assert.equal(fake.calls.length,1);
 const sent=fake.calls[0];assert.equal(sent.options.agent,false);assert.equal(sent.options.family,4);assert.equal(sent.options.minVersion,'TLSv1.2');assert.equal(sent.options.rejectUnauthorized,true);assert.equal(sent.options.servername,'servicios1.afip.gov.ar');assert.deepEqual(sent.options.ALPNProtocols,['http/1.1']);assert.equal(sent.options.signal,signal);
 assert.equal(sent.options.headers['Content-Length'],String(Buffer.byteLength(payload,'utf8')));assert.equal(sent.bytes.toString(),payload);assert.equal(sent.options.headers.SOAPAction,action);assert.equal(sent.options.headers['Accept-Encoding'],'identity');assert.equal(sent.options.headers.Connection,'close');
 assert.equal(sent.options.secureOptions,undefined);assert.equal(sent.options.checkServerIdentity,undefined);assert.equal(sent.options.ca,undefined);
 assert.equal(DEFAULT_CIPHERS,sent.options.ciphers.slice(0,-':!kDHE'.length));assert.doesNotMatch(sent.options.ciphers,/@SECLEVEL/);
 const negotiated=execFileSync('openssl',['ciphers','-v',sent.options.ciphers],{encoding:'utf8'});assert.doesNotMatch(negotiated,/Kx=DH\s/);assert.match(negotiated,/ECDHE-RSA/);assert.match(negotiated,/TLS_AES_128_GCM_SHA256/);
});
for(const url of ['https://otro.test/wsfev1/service.asmx','http://servicios1.afip.gov.ar/wsfev1/service.asmx',endpoint+'?redirect=otro',endpoint+'#otro','https://usuario:clave@servicios1.afip.gov.ar/wsfev1/service.asmx'])test(`HTTPS rechaza destinos no autorizados antes de enviar credenciales: ${url}`,async()=>{
 const fake=fakeRequest();await assert.rejects(()=>createArcaHttpsFetch(fake.request)(url,options),e=>e.code==='ARCA_HTTPS_NOT_ALLOWED');assert.equal(fake.calls.length,0);
});
for(const operation of ['loginCms','FECAEASolicitar'])test(`HTTPS no permite operaciones ajenas al sistema: ${operation}`,async()=>{
 const fake=fakeRequest();await assert.rejects(()=>createArcaHttpsFetch(fake.request)(endpoint,{...options,body:payload.replaceAll(method,operation),headers:{SOAPAction:'"http://ar.gov.afip.dif.FEV1/'+operation+'"'}}),e=>e.code==='ARCA_HTTPS_NOT_ALLOWED');assert.equal(fake.calls.length,0);
});
test('HTTPS permite enviar FECAESolicitar una vez como transporte principal sin reintentos internos',async()=>{
 const fake=fakeRequest({error:Object.assign(new Error('Respuesta perdida de prueba'),{code:'ECONNRESET'})});
 await assert.rejects(()=>createArcaHttpsFetch(fake.request)(endpoint,{...options,body:payload.replaceAll(method,'FECAESolicitar'),headers:{SOAPAction:'"http://ar.gov.afip.dif.FEV1/FECAESolicitar"'}}),e=>e.code==='ECONNRESET');assert.equal(fake.calls.length,1);
});
test('HTTPS devuelve el rechazo SOAP y el estado HTTP originales sin ocultarlos',async()=>{
 const body='<soap:Fault>Rechazo</soap:Fault>',fake=fakeRequest({status:500,body}),response=await createArcaHttpsFetch(fake.request)(endpoint,options);assert.equal(response.status,500);assert.equal(await response.text(),body);
});
test('HTTPS nunca sigue una redirección con el token del contribuyente',async()=>{
 const fake=fakeRequest({status:302,headers:{location:'https://otro.test/'}}),response=await createArcaHttpsFetch(fake.request)(endpoint,options);assert.equal(response.status,302);assert.equal(fake.calls.length,1);
});
test('HTTPS conserva el código de un error de red para el diagnóstico',async()=>{
 const fake=fakeRequest({error:Object.assign(new Error('Solo prueba'),{code:'ECONNRESET'})});await assert.rejects(()=>createArcaHttpsFetch(fake.request)(endpoint,options),e=>e.code==='ECONNRESET');assert.equal(fake.calls.length,1);
});
for(const response of [{headers:{'content-length':'1500001'}},{body:Buffer.alloc(1500001)}])test('HTTPS rechaza una respuesta que exceda el límite antes de interpretarla',async()=>{
 const fake=fakeRequest(response);await assert.rejects(()=>createArcaHttpsFetch(fake.request)(endpoint,options),e=>e.code==='ARCA_RESPONSE_TOO_LARGE');
});
test('HTTPS detecta una respuesta cortada y no la presenta como una consulta correcta',async()=>{
 const fake=fakeRequest({complete:false});await assert.rejects(()=>createArcaHttpsFetch(fake.request)(endpoint,options),e=>e.code==='ECONNRESET');
});
test('HTTPS respeta una cancelación previa sin abrir una conexión',async()=>{
 const fake=fakeRequest(),controller=new AbortController();controller.abort(new DOMException('Consulta cancelada','TimeoutError'));
 await assert.rejects(()=>createArcaHttpsFetch(fake.request)(endpoint,{...options,signal:controller.signal}),e=>e.name==='TimeoutError');assert.equal(fake.calls.length,0);
});
