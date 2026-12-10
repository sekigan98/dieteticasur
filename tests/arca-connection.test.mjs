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
function setup(fetcher,{environment='production',cached=true}={}){
 const cfg={...config,environment},values=new Map(),store={async get(key){return structuredClone(values.get(key)||null);},async setJSON(key,value){values.set(key,structuredClone(value));}};
 if(cached)values.set('ticket/'+createHash('sha256').update(cfg.environment+cfg.cuit+cfg.certificate).digest('hex'),ticket());
 return {client:createArcaClient({config:cfg,store,fetcher}),values};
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
