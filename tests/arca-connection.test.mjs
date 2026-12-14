import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import forge from 'node-forge';
import {createArcaClient,xmlEscape} from '../lib/server/arca.mjs';
import {validCUIT} from '../lib/fiscal.mjs';

const keys=forge.pki.rsa.generateKeyPair(2048),cert=forge.pki.createCertificate();
cert.publicKey=keys.publicKey;cert.serialNumber='01';cert.validity.notBefore=new Date(Date.now()-86400000);cert.validity.notAfter=new Date(Date.now()+86400000);
cert.setSubject([{name:'commonName',value:'Solo pruebas de conexion'}]);cert.setIssuer(cert.subject.attributes);cert.sign(keys.privateKey,forge.md.sha256.create());
const config={environment:'production',cuit:Array.from({length:10},(_,i)=>'2012345678'+i).find(validCUIT),pointOfSale:2,configured:true,certificate:Buffer.from(forge.pki.certificateToPem(cert)).toString('base64'),privateKey:Buffer.from(forge.pki.privateKeyToPem(keys.privateKey)).toString('base64')};
const namespace='http://ar.gov.afip.dif.FEV1/';
const soap=(method,result,status=200)=>new Response(`<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><${method}Response xmlns="${namespace}"><${method}Result>${result}</${method}Result></${method}Response></soap:Body></soap:Envelope>`,{status,headers:{'Content-Type':'text/xml'}});
const errors=(...codes)=>'<Errors>'+codes.map(code=>`<Err><Code>${code}</Code><Msg>${code===602?'Sin Resultados: - Metodo FEParamGetPtosVenta':'Rechazo de prueba'}</Msg></Err>`).join('')+'</Errors>';
const point=(extra='')=>`<ResultGet><PtoVenta><Nro>2</Nro><EmisionTipo>CAE</EmisionTipo><Bloqueado>N</Bloqueado>${extra}</PtoVenta></ResultGet>`;
function ticket(){return {token:'token-privado-de-prueba',sign:'firma-privada-de-prueba',expiresAt:new Date(Date.now()+3600000).toISOString()};}
function login(){const ta=ticket(),xml=`<loginTicketResponse><header><expirationTime>${ta.expiresAt}</expirationTime></header><credentials><token>${ta.token}</token><sign>${ta.sign}</sign></credentials></loginTicketResponse>`;return new Response(`<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><loginCmsResponse><loginCmsReturn>${xmlEscape(xml)}</loginCmsReturn></loginCmsResponse></soap:Body></soap:Envelope>`);}
function setup(fetcher,{environment='production',cached=true,fallbackFetcher,wsfeFetcher}={}){
 const cfg={...config,environment},values=new Map(),store={async get(key){return structuredClone(values.get(key)||null);},async setJSON(key,value){values.set(key,structuredClone(value));}};
 if(cached)values.set('ticket/'+createHash('sha256').update(cfg.environment+cfg.cuit+cfg.certificate).digest('hex'),ticket());
 return {client:createArcaClient({config:cfg,store,fetcher,fallbackFetcher,wsfeFetcher}),values};
}
test('una autenticación de 16 segundos no se corta al antiguo límite de 12 segundos',async t=>{
 let clock=Date.now();const limits=new Map(),calls=[];t.mock.method(Date,'now',()=>clock);
 t.mock.method(AbortSignal,'timeout',ms=>{const signal=new AbortController().signal;limits.set(signal,ms);return signal;});
 const {client}=setup(async(url,options)=>{
  const auth=url.includes('/LoginCms'),duration=auth?16000:7000;calls.push({url,limit:limits.get(options.signal)});
  clock+=duration;if(duration>limits.get(options.signal))throw new DOMException('Timeout','TimeoutError');
  return auth?login():soap('FEParamGetPtosVenta',point());
 },{cached:false});
 assert.equal((await client.checkConnection()).connected,true);assert.equal(calls.length,2);assert.ok(calls[0].limit>=16000);assert.ok(calls[0].limit<=25000);assert.ok(calls[1].limit<=25000);
});
test('las consultas comparten un presupuesto y una emisión no se envía después de agotarlo',async t=>{
 let clock=Date.now();const limits=new Map(),calls=[];t.mock.method(Date,'now',()=>clock);
 t.mock.method(AbortSignal,'timeout',ms=>{const signal=new AbortController().signal;limits.set(signal,ms);return signal;});
 const {client}=setup(async(url,options)=>{
  calls.push(limits.get(options.signal));
  if(options.body.includes('<FECompUltimoAutorizado ')){clock+=24000;return soap('FECompUltimoAutorizado','<CbteNro>0</CbteNro>');}
  clock+=21000;return soap('FECompConsultar',errors(602));
 });
 assert.equal(await client.lastNumber(),0);assert.equal(await client.consult(1),null);assert.deepEqual(calls,[25000,21000]);
 await assert.rejects(()=>client.authorize({totalCents:100,date:'2026-12-10',buyer:{documentType:99,document:'0',vatCondition:5}},1),e=>e.code==='ARCA_COMMUNICATION'&&e.details.reason==='timeout');
 assert.equal(calls.length,2);
});
for(const [name,error,reason,code] of [
 ['timeout',new DOMException('SECRET-CMS','TimeoutError'),'timeout','TIMEOUT'],
 ['DNS',new TypeError('SECRET-CMS',{cause:Object.assign(new Error('SECRET-KEY'),{code:'ENOTFOUND'})}),'dns','ENOTFOUND'],
 ['TLS',new TypeError('SECRET-CMS',{cause:Object.assign(new Error('SECRET-KEY'),{code:'UNABLE_TO_VERIFY_LEAF_SIGNATURE'})}),'tls','UNABLE_TO_VERIFY_LEAF_SIGNATURE'],
 ['socket',new TypeError('SECRET-CMS',{cause:Object.assign(new Error('SECRET-KEY'),{code:'ECONNRESET'})}),'network','ECONNRESET'],
 ['aggregate',new TypeError('SECRET-CMS',{cause:new AggregateError([Object.assign(new Error('SECRET-KEY'),{code:'ETIMEDOUT'})])}),'timeout','ETIMEDOUT']
])test(`la comprobación identifica ${name} en WSAA sin exponer credenciales ni anunciar una factura pendiente`,async()=>{
 let calls=0;const {client}=setup(async()=>{calls++;throw error;},{cached:false});
 await assert.rejects(()=>client.checkConnection(),e=>{
  assert.equal(e.code,'ARCA_COMMUNICATION');assert.equal(e.details.service,'WSAA');assert.equal(e.details.environment,'production');assert.equal(e.details.operation,'loginCms');assert.equal(e.details.reason,reason);assert.equal(e.details.transportCode,code);
  assert.doesNotMatch(JSON.stringify({message:e.message,details:e.details}),/SECRET|PRIVATE KEY|token-privado|firma-privada|operación queda pendiente|misma factura/);return true;
 });assert.equal(calls,1);
});
test('un corte al consultar puntos de venta informa WSFE y no reintenta solicitudes automáticamente',async()=>{
 let calls=0;const {client}=setup(async()=>{calls++;throw Object.assign(new Error('SECRET'),{code:'ECONNRESET'});});
 await assert.rejects(()=>client.checkConnection(),e=>e.code==='ARCA_COMMUNICATION'&&e.details.service==='WSFE'&&e.details.operation==='FEParamGetPtosVenta'&&!e.message.includes('pendiente'));assert.equal(calls,1);
});
test('un corte después de enviar FECAESolicitar conserva el aviso para recuperar la misma venta',async()=>{
 let calls=0;const {client}=setup(async()=>{calls++;throw Object.assign(new Error('SECRET'),{code:'ECONNRESET'});});
 await assert.rejects(()=>client.authorize({totalCents:100,date:'2026-12-10',buyer:{documentType:99,document:'0',vatCondition:5}},1),e=>e.details.operation==='FECAESolicitar'&&/emisión queda pendiente/.test(e.message)&&/misma venta/.test(e.message));assert.equal(calls,1);
});
for(const [name,response,reason] of [
 ['HTML 503',()=>new Response('<html>SECRET-UPSTREAM</html>',{status:503}),'invalid_response'],
 ['empty',()=>new Response(null,{status:502}),'empty_response'],
 ['oversized',()=>new Response('SECRET-UPSTREAM',{headers:{'content-length':'1500001'}}),'response_size'],
 ['invalid XML',()=>new Response('<soap:Envelope>SECRET-UPSTREAM'),'invalid_response']
])test(`la respuesta ${name} se informa sin filtrar el cuerpo recibido`,async()=>{
 const {client}=setup(async()=>response());await assert.rejects(()=>client.checkConnection(),e=>e.code==='ARCA_COMMUNICATION'&&e.details.reason===reason&&!e.message.includes('SECRET'));
});
for(const result of [errors(602),''])test(`homologación consulta numeración cuando el listado ${result?'devuelve 602':'está vacío'}`,async()=>{
 const calls=[];const {client}=setup(async(url,options)=>{
  calls.push(options.body);assert.ok(!options.body.includes('FECAESolicitar'));
  return options.body.includes('<FEParamGetPtosVenta ')?soap('FEParamGetPtosVenta',result):soap('FECompUltimoAutorizado','<PtoVta>2</PtoVta><CbteTipo>11</CbteTipo><CbteNro>0</CbteNro>');
 },{environment:'homologation'});
 const checked=await client.checkConnection();assert.equal(checked.connected,true);assert.match(checked.warning,/solo habilita pruebas/);assert.equal(calls.length,2);assert.match(calls[1],/<PtoVta>2<\/PtoVta><CbteTipo>11<\/CbteTipo>/);
});
for(const result of [errors(602),'',point('<FchBaja>20261201</FchBaja>'),point().replace('<Bloqueado>N</Bloqueado>','<Bloqueado>S</Bloqueado>'),point().replace('<EmisionTipo>CAE</EmisionTipo>','<EmisionTipo>CAEA</EmisionTipo>')])test(`producción no habilita un punto ausente, bloqueado o incompatible: ${result}`,async()=>{
 let calls=0;const {client}=setup(async()=>{calls++;return soap('FEParamGetPtosVenta',result);});await assert.rejects(()=>client.checkConnection());assert.equal(calls,1);
});
test('un error de autorización mezclado con 602 no se oculta con la alternativa de homologación',async()=>{
 let calls=0;const {client}=setup(async()=>{calls++;return soap('FEParamGetPtosVenta',errors(602,600));},{environment:'homologation'});await assert.rejects(()=>client.checkConnection(),/600/);assert.equal(calls,1);
});
for(const result of [errors(600),'<CbteNro></CbteNro>','<CbteNro>incorrecto</CbteNro>'])test(`la alternativa de homologación requiere una consulta válida de numeración: ${result}`,async()=>{
 const {client}=setup(async(url,options)=>options.body.includes('<FEParamGetPtosVenta ')?soap('FEParamGetPtosVenta',errors(602)):soap('FECompUltimoAutorizado',result),{environment:'homologation'});await assert.rejects(()=>client.checkConnection());
});
for(const method of ['checkConnection','lastNumber','consult'])test(`una consulta ${method} puede recuperarse una vez con HTTPS nuevo`,async()=>{
 let initial=0,fallback=0;
 const {client,values}=setup(async(url,options)=>{
  initial++;assert.ok(!url.includes('LoginCms'));assert.equal(options.headers['Accept-Encoding'],'identity');assert.equal(options.headers.Connection,'close');assert.equal(Number(options.headers['Content-Length']),Buffer.byteLength(options.body,'utf8'));throw new TypeError('fetch failed');
 },{fallbackFetcher:async(url,options)=>{
  fallback++;assert.match(url,/^https:\/\/servicios1\.afip\.gov\.ar\/wsfev1\/service\.asmx$/);
  assert.ok(!options.body.includes('FECAESolicitar'));
  return method==='checkConnection'?soap('FEParamGetPtosVenta',point()):method==='lastNumber'?soap('FECompUltimoAutorizado','<CbteNro>0</CbteNro>'):soap('FECompConsultar',errors(602));
 }});
 const result=await client[method](1);assert.equal(method==='checkConnection'?result.connected:result,method==='checkConnection'?true:method==='lastNumber'?0:null);assert.equal(initial,1);assert.equal(fallback,1);assert.equal(values.size,1);
});
test('la alternativa HTTPS no repite login ni la emisión de una factura',async()=>{
 for(const cached of [false,true]){
  let calls=0,fallback=0;const {client}=setup(async()=>{calls++;throw new TypeError('fetch failed');},{cached,fallbackFetcher:async()=>{fallback++;throw new Error('Nunca debería llamarse');}});
  await assert.rejects(()=>cached?client.authorize({totalCents:100,date:'2026-12-10',buyer:{documentType:99,document:'0',vatCondition:5}},1):client.checkConnection(),e=>e.code==='ARCA_COMMUNICATION');assert.equal(calls,1);assert.equal(fallback,0);
 }
});
test('un rechazo funcional de ARCA no se convierte en un reintento de transporte',async()=>{
 let fallback=0;const {client}=setup(async()=>soap('FEParamGetPtosVenta',errors(600)),{fallbackFetcher:async()=>{fallback++;throw new Error('No corresponde repetir');}});
 await assert.rejects(()=>client.checkConnection(),/600/);assert.equal(fallback,0);
});
test('un fallo TLS específico se muestra y conserva la verificación del certificado del servidor',async()=>{
 let fallback=0;const code='ERR_SSL_UNSAFE_LEGACY_RENEGOTIATION_DISABLED',failure=Object.assign(new Error('SECRET-TLS'),{code});
 const {client}=setup(async()=>{throw new TypeError('fetch failed',{cause:failure});},{fallbackFetcher:async()=>{fallback++;throw new Error('No corresponde omitir TLS');}});
 await assert.rejects(()=>client.checkConnection(),e=>e.details.reason==='tls'&&e.details.transportCode===code&&e.message.includes(code)&&!e.message.includes('SECRET'));assert.equal(fallback,0);
});
test('si ambos transportes fallan se informa el código HTTPS sin crear otra consulta ni exponer tokens',async()=>{
 let fallback=0;const {client}=setup(async()=>{throw new TypeError('SECRET-FETCH');},{fallbackFetcher:async()=>{fallback++;throw Object.assign(new Error('SECRET-TOKEN'),{code:'ENOTFOUND'});}});
 await assert.rejects(()=>client.checkConnection(),e=>e.details.transport==='https'&&e.details.phase==='request'&&e.details.transportCode==='ENOTFOUND'&&/https/.test(e.message)&&!e.message.includes('SECRET'));assert.equal(fallback,1);
});
test('la alternativa HTTPS respeta el presupuesto restante de la misma comprobación',async t=>{
 let clock=Date.now(),fallback=0;const limits=new Map();t.mock.method(Date,'now',()=>clock);t.mock.method(AbortSignal,'timeout',ms=>{const signal=new AbortController().signal;limits.set(signal,ms);return signal;});
 const {client}=setup(async()=>{clock+=30000;throw new TypeError('fetch failed');},{fallbackFetcher:async(url,options)=>{fallback++;assert.equal(limits.get(options.signal),15000);return soap('FEParamGetPtosVenta',point());}});
 assert.equal((await client.checkConnection()).connected,true);assert.equal(fallback,1);
});
test('un fallo al leer el cuerpo se identifica por fase y tipo sin publicar el mensaje interno',async()=>{
 const {client}=setup(async()=>({status:200,headers:new Headers(),body:{getReader(){throw new TypeError('SECRET-BODY');}}}));
 await assert.rejects(()=>client.checkConnection(),e=>e.details.phase==='read_body'&&e.details.transportCode==='TYPE_ERROR'&&e.message.includes('read_body')&&!e.message.includes('SECRET'));
});
test('WSAA usa su transporte y todas las operaciones WSFE pasan por el transporte TLS configurado',async()=>{
 let logins=0;const methods=[];
 const {client}=setup(async url=>{logins++;assert.ok(url.includes('/LoginCms'));return login();},{cached:false,wsfeFetcher:async(url,options)=>{
  assert.ok(url.includes('/wsfev1/service.asmx'));const method=new Headers(options.headers).get('SOAPAction').replaceAll('"','').split('/').pop();methods.push(method);
  return method==='FEParamGetPtosVenta'?soap(method,point()):method==='FECompUltimoAutorizado'?soap(method,'<CbteNro>0</CbteNro>'):method==='FECompConsultar'?soap(method,errors(602)):soap(method,'<FeDetResp><FECAEDetResponse><Resultado>A</Resultado><CAE>70000000000001</CAE><CAEFchVto>20991231</CAEFchVto></FECAEDetResponse></FeDetResp>');
 }});
 assert.equal((await client.checkConnection()).connected,true);assert.equal(await client.lastNumber(),0);assert.equal(await client.consult(1),null);assert.equal((await client.authorize({totalCents:100,date:'2026-12-10',buyer:{documentType:99,document:'0',vatCondition:5}},1)).cae,'70000000000001');assert.equal(logins,1);assert.deepEqual(methods,['FEParamGetPtosVenta','FECompUltimoAutorizado','FECompConsultar','FECAESolicitar']);
});
test('un fallo de la emisión en el transporte WSFE no vuelve a enviar FECAESolicitar',async()=>{
 let sends=0,fallback=0;const {client}=setup(async()=>{throw new Error('No debe usarse el transporte anterior');},{wsfeFetcher:async()=>{sends++;throw Object.assign(new Error('Corte simulado'),{code:'ECONNRESET'});},fallbackFetcher:async()=>{fallback++;return soap('FECAESolicitar','');}});
 await assert.rejects(()=>client.authorize({totalCents:100,date:'2026-12-10',buyer:{documentType:99,document:'0',vatCondition:5}},1),e=>e.code==='ARCA_COMMUNICATION');assert.equal(sends,1);assert.equal(fallback,0);
});
test('el error DH pequeño de HTTPS conserva el diagnóstico aunque Node lo envuelva como EPROTO',async()=>{
 const {client}=setup(async()=>{throw Object.assign(new Error('write EPROTO: SSL routines: dh key too small SECRET-INTERNO'),{code:'EPROTO'});});
 await assert.rejects(()=>client.checkConnection(),e=>e.details.reason==='tls'&&e.details.transportCode==='ERR_SSL_DH_KEY_TOO_SMALL'&&!e.message.includes('SECRET'));
});

for(const date of ['','<FchBaja> NULL </FchBaja>','<FchBaja>00000000</FchBaja>','<FchBaja>0000-00-00</FchBaja>'])test(`un punto CAE activo admite espacios y una fecha de baja ausente: ${date}`,async()=>{
 const response=point(date).replace('<Nro>2</Nro>','<Nro>00002</Nro>').replace('<EmisionTipo>CAE</EmisionTipo>','<EmisionTipo> CAE </EmisionTipo>').replace('<Bloqueado>N</Bloqueado>','<Bloqueado> N </Bloqueado>');
 const {client}=setup(async()=>soap('FEParamGetPtosVenta',response));
 assert.deepEqual(await client.checkConnection(),{connected:true,pointOfSale:2,environment:'production'});
});
for(const [response,reason,expected] of [
 [point().replace('<Nro>2</Nro>','<Nro>3</Nro>'),'not_listed',/00003 \(CAE\)/],
 [point().replace('<Bloqueado>N</Bloqueado>','<Bloqueado> S </Bloqueado>'),'blocked',/bloqueado/],
 [point().replace('<Bloqueado>N</Bloqueado>','<Bloqueado></Bloqueado>'),'unknown_status',/estado de bloqueo/],
 [point('<FchBaja>20261210</FchBaja>'),'deactivated',/20261210/],
 [point().replace('<EmisionTipo>CAE</EmisionTipo>','<EmisionTipo> CAEA </EmisionTipo>'),'emission_type',/tipo de emisión CAEA/]
])test(`la consulta explica por qué no habilita el punto: ${reason}`,async()=>{
 let calls=0;const {client}=setup(async()=>{calls++;return soap('FEParamGetPtosVenta',response);});
 await assert.rejects(()=>client.checkConnection(),error=>{
  assert.equal(error.code,'ARCA_POINT_OF_SALE');assert.equal(error.details.reason,reason);assert.equal(error.details.pointOfSale,2);
  assert.match(error.message,expected);assert.match(error.message,/00002.*Producción/);
  assert.doesNotMatch(JSON.stringify(error.details),/token-privado|firma-privada|PRIVATE KEY/);return true;
 });assert.equal(calls,1);
});

for(const type of ['CAE - MONOTRIBUTO',' cae  -  monotributo '])test(`el punto Web Services de monotributo admite su descripción CAE: ${type}`,async()=>{
 let calls=0;const {client}=setup(async(url,options)=>{
  calls++;assert.ok(options.body.includes('<FEParamGetPtosVenta '));assert.ok(!options.body.includes('FECAESolicitar'));
  return soap('FEParamGetPtosVenta',point().replace('<EmisionTipo>CAE</EmisionTipo>',`<EmisionTipo>${type}</EmisionTipo>`));
 });
 assert.deepEqual(await client.checkConnection(),{connected:true,pointOfSale:2,environment:'production'});assert.equal(calls,1);
});
for(const type of ['CAEA','CAEA - MONOTRIBUTO','CAE - DESCONOCIDO','CAE - MONOTRIBUTO CAEA','CAE - MONOTRIBUTO EXTRA'])test(`no se habilita una modalidad distinta por compartir el prefijo CAE: ${type}`,async()=>{
 const {client}=setup(async()=>soap('FEParamGetPtosVenta',point().replace('<EmisionTipo>CAE</EmisionTipo>',`<EmisionTipo>${type}</EmisionTipo>`)));
 await assert.rejects(()=>client.checkConnection(),error=>error.code==='ARCA_POINT_OF_SALE'&&error.details.reason==='emission_type');
});
for(const [extra,blocked,reason] of [['','S','blocked'],['<FchBaja>20261214</FchBaja>','N','deactivated']])test(`el rótulo CAE de monotributo no omite la comprobación de ${reason}`,async()=>{
 const response=point(extra).replace('<EmisionTipo>CAE</EmisionTipo>','<EmisionTipo>CAE - MONOTRIBUTO</EmisionTipo>').replace('<Bloqueado>N</Bloqueado>',`<Bloqueado>${blocked}</Bloqueado>`);
 const {client}=setup(async()=>soap('FEParamGetPtosVenta',response));
 await assert.rejects(()=>client.checkConnection(),error=>error.code==='ARCA_POINT_OF_SALE'&&error.details.reason===reason);
});
