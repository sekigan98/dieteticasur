import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {validCUIT,validateBuyer,buildFiscalDraft,fiscalQRData,anonymousConsumerFinal,consumerFinalIdentificationThresholdCents} from '../lib/fiscal.mjs';
import {buildFiscalPdf} from '../lib/fiscal-pdf.mjs';
import {inventoryToday} from '../lib/inventory.mjs';
import {emptyFinance} from '../lib/finance.mjs';
import {arcaConfig,publicArcaConfig,readXML,signTicketRequest,createArcaClient,xmlEscape} from '../lib/server/arca.mjs';
import {fiscalApi,fiscalSaleKey,guardFiscalMutation} from '../lib/server/fiscal-api.mjs';
import {sessionCookie} from '../lib/server/security.mjs';
import {createHandler} from '../netlify/functions/sur-api.mjs';
import {emptyCatalog} from '../lib/server/store.mjs';
process.env.ADMIN_PASSWORD='clave-pruebas-facturacion';process.env.ADMIN_SESSION_SECRET='f'.repeat(64);
const cuit=Array.from({length:10},(_,i)=>'2012345678'+i).find(validCUIT);
const buyer={name:'Cliente de prueba',address:'Domicilio de prueba 123',document:'30123456',documentType:96,vatCondition:5};
const config={environment:'homologation',cuit,pointOfSale:10,name:'Emisor de prueba',address:'Dirección de prueba',iibb:'Exento',startedOn:'2020-01-01',configured:true,enabled:true,missing:[],certificate:'private-cert',privateKey:'private-key'};
const sale={id:'sale-1',kind:'sale',precision:'day',saleScope:'single',date:inventoryToday(),amountCents:123456,items:[],title:'Venta de productos',payments:[{method:'cash',grossCents:123456,feeCents:0}],notes:'',category:'Ventas'};
const year=Number(sale.date.slice(0,4));
function memory(){const data=new Map();return{data,async get(k){return structuredClone(data.get(k)?.data??null);},async getWithMetadata(k){return structuredClone(data.get(k)??null);},async setJSON(k,value,options={}){const old=data.get(k);if(options.onlyIfNew&&old||options.onlyIfMatch&&old?.etag!==options.onlyIfMatch)return{modified:false};const etag=crypto.randomUUID();data.set(k,{data:structuredClone(value),etag});return{modified:true,etag};}};}
function request(body,path=`https://sur.test/api/admin/fiscal?year=${year}`){const req=new Request(path,{method:body?'POST':'GET',headers:{'content-type':'application/json',origin:'https://sur.test'},...(body?{body:JSON.stringify(body)}:{})});return new Request(req,{headers:{...Object.fromEntries(req.headers),cookie:sessionCookie(req).split(';')[0]}});}
async function setup(){const services={catalog:memory(),finance:memory(),fiscal:memory()};await services.catalog.setJSON('catalog',emptyCatalog());await services.finance.setJSON(`year-${year}`,{...emptyFinance(year),version:'v',entries:[sale]});return services;}
function clientMock(){let calls=0;const approved=new Map();return{approved,get calls(){return calls;},async lastNumber(){return approved.size?Math.max(...approved.keys()):0;},async consult(number){return approved.get(number)||null;},async authorize(draft,number){calls++;approved.set(number,{CbteDesde:String(number),CbteHasta:String(number),ImpTotal:String(draft.totalCents/100),DocTipo:String(draft.buyer.documentType),DocNro:draft.buyer.document,CbteFch:draft.date.replaceAll('-',''),CodAutorizacion:'70000000000001',FchVto:'20991231'});return{cae:'70000000000001',caeExpiresOn:'20991231',observations:[]};},async checkConnection(){return{connected:true};}};}
const issue={action:'issue',saleId:sale.id,generation:'legacy',buyer};
test('emisión automática usa consumidor final y los datos guardados sin pedir formulario',async()=>{
 const services=await setup(),client=clientMock();
 const automatic={action:'issue',saleId:sale.id,generation:'legacy',automatic:true,totalCents:1,buyer:{document:'manipulado'}};
 const response=await fiscalApi(request(automatic),services,{config,client}),invoice=(await response.json()).invoice;
 assert.equal(invoice.status,'authorized');assert.equal(invoice.totalCents,sale.amountCents);assert.deepEqual(invoice.buyer,anonymousConsumerFinal());assert.equal(client.calls,1);
 await fiscalApi(request(automatic),services,{config,client});assert.equal(client.calls,1);
});
test('una prueba permite emitir la factura real y la autorización real cierra nuevas emisiones',async()=>{
 const services=await setup(),trial=clientMock(),production=clientMock();
 const productionConfig={...config,environment:'production',pointOfSale:2};
 const trialInvoice=(await(await fiscalApi(request(issue),services,{config,client:trial})).json()).invoice;
 const realInvoice=(await(await fiscalApi(request(issue),services,{config:productionConfig,client:production})).json()).invoice;
 const repeat=(await(await fiscalApi(request(issue),services,{config:productionConfig,client:production})).json());
 assert.equal(repeat.alreadyAuthorized,true);
 assert.deepEqual(repeat.invoice,realInvoice);
 const switched=(await(await fiscalApi(request(issue),services,{config:{...config,pointOfSale:20},client:trial})).json());
 assert.equal(switched.alreadyAuthorized,true);
 assert.deepEqual(switched.invoice,realInvoice);
 assert.equal(trial.calls,1);
 assert.equal(production.calls,1);
 const route=`https://sur.test/api/admin/fiscal?year=${year}&saleId=${sale.id}`;
 const normal=(await(await fiscalApi(request(null,route),services,{config})).json()).invoice;
 const trialPdf=(await(await fiscalApi(request(null,route+'&environment=homologation'),services,{config:productionConfig})).json()).invoice;
 assert.deepEqual(normal,realInvoice);
 assert.deepEqual(trialPdf,trialInvoice);
});
test('el umbral de identificación se comprueba en el servidor antes de reservar numeración',async()=>{
 const services=await setup(),client=clientMock();let numberCalls=0;client.lastNumber=async()=>{numberCalls++;return 0;};
 await services.finance.setJSON(`year-${year}`,{...emptyFinance(year),version:'v',entries:[{...sale,amountCents:consumerFinalIdentificationThresholdCents}]});
 await assert.rejects(()=>fiscalApi(request({action:'issue',saleId:sale.id,automatic:true,totalCents:1}),services,{config,client}),e=>e.status===422&&e.code==='BUYER_DATA_REQUIRED');
 assert.equal(numberCalls,0);assert.equal(client.calls,0);assert.equal((await services.catalog.get('catalog')).fiscalPending,undefined);
 const response=await fiscalApi(request(issue),services,{config,client});assert.equal((await response.json()).invoice.totalCents,consumerFinalIdentificationThresholdCents);assert.equal(client.calls,1);
});
test('la identificación de consumidor final respeta el límite exacto y la configuración del emisor',()=>{
 assert.equal(buildFiscalDraft({...sale,amountCents:consumerFinalIdentificationThresholdCents-1},anonymousConsumerFinal(),config).buyer.documentType,99);
 assert.throws(()=>buildFiscalDraft({...sale,amountCents:consumerFinalIdentificationThresholdCents},anonymousConsumerFinal(),config),e=>e.code==='BUYER_DATA_REQUIRED');
 assert.throws(()=>buildFiscalDraft(sale,anonymousConsumerFinal(),{...config,identificationThresholdCents:10000}),e=>e.code==='BUYER_DATA_REQUIRED');
 assert.throws(()=>validateBuyer({...anonymousConsumerFinal(),document:'123'}),/documento 0/);
 assert.throws(()=>validateBuyer({...anonymousConsumerFinal(),vatCondition:1}),/CUIT/);
 const cfg=arcaConfig({ARCA_CONSUMER_FINAL_LIMIT_PESOS:'100'});assert.equal(cfg.identificationThresholdCents,10000);assert.ok(arcaConfig({ARCA_CONSUMER_FINAL_LIMIT_PESOS:'incorrecto'}).missing.includes('ARCA_CONSUMER_FINAL_LIMIT_PESOS'));
});
test('una respuesta perdida al facturar automáticamente recupera la misma autorización',async()=>{
 const services=await setup(),client=clientMock(),authorize=client.authorize;let fail=true;
 client.authorize=async(...args)=>{const result=await authorize(...args);if(fail){fail=false;throw new Error('Respuesta perdida');}return result;};
 const automatic={action:'issue',saleId:sale.id,automatic:true};
 await assert.rejects(()=>fiscalApi(request(automatic),services,{config,client}),/perdida/);
 const invoice=(await(await fiscalApi(request(automatic),services,{config,client})).json()).invoice;assert.equal(invoice.status,'authorized');assert.equal(invoice.buyer.documentType,99);assert.equal(client.calls,1);
});
test('el QR del consumidor final sin identificar omite documentos y su PDF sigue siendo válido',async()=>{
 const invoice={...buildFiscalDraft(sale,anonymousConsumerFinal(),config),status:'authorized',environment:'homologation',number:1,cae:'70000000000001',caeExpiresOn:'20991231'};
 const qr=fiscalQRData(invoice);assert.equal(qr.tipoDocRec,undefined);assert.equal(qr.nroDocRec,undefined);const bytes=await buildFiscalPdf(invoice);assert.equal(Buffer.from(bytes).subarray(0,4).toString(),'%PDF');
});
test('configuración fiscal falla cerrada y nunca devuelve clave ni certificado al navegador',()=>{
 const empty=arcaConfig({});assert.equal(empty.configured,false);assert.equal(empty.enabled,false);assert.equal(empty.environment,'homologation');const safe=publicArcaConfig(config);assert.equal(safe.certificate,undefined);assert.equal(safe.privateKey,undefined);assert.ok(empty.missing.includes('ARCA_CUIT'));
});
test('Factura C valida receptor y toma el importe bruto guardado, no un total enviado',()=>{
 const draft=buildFiscalDraft(sale,buyer,config);assert.equal(draft.type,11);assert.equal(draft.totalCents,123456);assert.equal(draft.date,inventoryToday());assert.equal(validCUIT(cuit),true);assert.throws(()=>validateBuyer({...buyer,document:'123'}),/DNI/);assert.throws(()=>validateBuyer({...buyer,vatCondition:1}),/CUIT/);assert.throws(()=>buildFiscalDraft({...sale,saleScope:'daily'},buyer,config),/individuales/);assert.throws(()=>buildFiscalDraft({...sale,voided:true},buyer,config),/individuales/);
});
test('la primera emisión se guarda una vez; reintentar no emite ni cobra nuevamente',async()=>{
 const services=await setup(),client=clientMock();const first=await fiscalApi(request({...issue,totalCents:1}),services,{config,client});const invoice=(await first.json()).invoice;assert.equal(invoice.totalCents,sale.amountCents);assert.equal(invoice.status,'authorized');assert.equal(invoice.number,1);
 const again=await fiscalApi(request(issue),services,{config,client});assert.equal((await again.json()).invoice.cae,invoice.cae);assert.equal(client.calls,1);assert.equal((await services.finance.get(`year-${year}`)).entries.length,1);assert.equal((await services.catalog.get('catalog')).fiscalPending,undefined);
 const list=await fiscalApi(request(),services,{config,client});assert.equal((await list.json()).invoices.length,1);
});
test('una respuesta perdida después de autorizar recupera el mismo CAE por consulta',async()=>{
 const services=await setup(),client=clientMock(),original=client.authorize;let fail=true;
 client.authorize=async(...args)=>{const result=await original(...args);if(fail){fail=false;throw new Error('Respuesta perdida');}return result;};
 await assert.rejects(()=>fiscalApi(request(issue),services,{config,client}),/perdida/);const lock=await services.catalog.get('catalog');assert.ok(lock.fiscalPending);assert.equal(lock.fiscalPending.busyUntil,0);assert.equal((await services.fiscal.get(fiscalSaleKey('homologation','legacy',year,sale.id))).status,'pending');
 const recovered=await fiscalApi(request(issue),services,{config,client});assert.equal((await recovered.json()).invoice.number,1);assert.equal(client.calls,1);assert.equal((await services.catalog.get('catalog')).fiscalPending,undefined);
});
test('una factura en curso bloquea doble clic, otra venta y edición financiera',async()=>{
 const services=await setup(),client=clientMock();let entered,finish;const started=new Promise(r=>entered=r),wait=new Promise(r=>finish=r),original=client.authorize;
 client.authorize=async(...args)=>{entered();await wait;return original(...args);};
 const first=fiscalApi(request(issue),services,{config,client});await started;
 await assert.rejects(()=>fiscalApi(request(issue),services,{config,client}),/procesando/);await assert.rejects(()=>fiscalApi(request({...issue,saleId:'other-sale'}),services,{config,client}),/otra factura/);
 const response=await createHandler(()=>services)(request({action:'saveEntry',version:'v',entry:sale},`https://sur.test/api/admin/finance?year=${year}`));assert.equal(response.status,409);
 const other=await createHandler(()=>services)(request({action:'saveEntry',version:'v',entry:{id:'other-income',date:inventoryToday(),kind:'income',title:'Otro ingreso',category:'Otros',amountCents:1000}},`https://sur.test/api/admin/finance?year=${year}`));assert.equal(other.status,200);
 finish();await first;assert.equal(client.calls,1);
});
test('un rechazo confirmado libera la reserva y permite corregir al receptor',async()=>{
 const services=await setup(),client=clientMock();client.authorize=async()=>({rejected:true,message:'Datos del receptor rechazados'});
 await assert.rejects(()=>fiscalApi(request(issue),services,{config,client}),/receptor rechazados/);assert.equal((await services.catalog.get('catalog')).fiscalPending,undefined);
 const record=await services.fiscal.get(fiscalSaleKey('homologation','legacy',year,sale.id));assert.equal(record.status,'rejected');client.authorize=clientMock().authorize;
 assert.equal((await(await fiscalApi(request(issue),services,{config,client})).json()).invoice.status,'authorized');
});
test('si se corta la escritura antes de guardar la factura, la reserva sigue protegiendo la venta',async()=>{
 const services=await setup(),client=clientMock(),save=services.fiscal.setJSON.bind(services.fiscal);let fail=true;
 services.fiscal.setJSON=async(k,v,o)=>{if(fail&&k.startsWith('invoice/')){fail=false;throw new Error('Sin conexión al almacenamiento');}return save(k,v,o);};
 await assert.rejects(()=>fiscalApi(request(issue),services,{config,client}),/almacenamiento/);assert.ok((await services.catalog.get('catalog')).fiscalPending);assert.equal(client.calls,0);
 await fiscalApi(request(issue),services,{config,client});assert.equal(client.calls,1);
});
test('un comprobante reservado con datos distintos nunca dispara una segunda factura',async()=>{
 const services=await setup(),client=clientMock();client.consult=async()=>({CbteDesde:'1',CbteHasta:'1',ImpTotal:'1',DocTipo:'96',DocNro:'12345678',CbteFch:inventoryToday().replaceAll('-',''),CodAutorizacion:'70000000000001'});
 await assert.rejects(()=>fiscalApi(request(issue),services,{config,client}),/datos diferentes/);assert.equal(client.calls,0);assert.ok((await services.catalog.get('catalog')).fiscalPending);
});
test('un CAE guardado con listado incompleto se termina de registrar aun con emisión deshabilitada',async()=>{
 const services=await setup(),client=clientMock(),save=services.fiscal.setJSON.bind(services.fiscal);let fail=true;
 services.fiscal.setJSON=async(k,v,o)=>{if(fail&&k.startsWith('ledger/')&&v.records?.some(record=>record.status==='authorized')){fail=false;throw new Error('Interrupción del índice');}return save(k,v,o);};
 await assert.rejects(()=>fiscalApi(request(issue),services,{config,client}),/índice/);
 const query=`https://sur.test/api/admin/fiscal?year=${year}&saleId=${sale.id}&generation=legacy`,before=await(await fiscalApi(request(undefined,query),services,{config,client})).json();
 assert.equal(before.invoice.status,'authorized');assert.equal(before.needsRecovery,true);
 const recovered=await fiscalApi(request(issue),services,{config:{...config,enabled:false},client});assert.equal((await recovered.json()).invoice.status,'authorized');assert.equal(client.calls,1);assert.equal((await services.catalog.get('catalog')).fiscalPending,undefined);
});
test('ventas facturadas bloquean edición, anulación y vaciado sin borrar el registro fiscal',async()=>{
 const services=await setup(),client=clientMock();await fiscalApi(request(issue),services,{config,client});
 for(const action of ['saveEntry','voidEntry','restoreEntry'])await assert.rejects(()=>guardFiscalMutation(services.fiscal,{action,id:sale.id,entry:sale},'legacy',year),/factura/);
 for(const action of ['resetYear','resetAll','restore'])await assert.rejects(()=>guardFiscalMutation(services.fiscal,{action},'legacy',year),/facturadas|fiscales/);
 assert.equal((await services.fiscal.get(fiscalSaleKey('homologation','legacy',year,sale.id))).status,'authorized');
});
test('cambiar de ambiente no reutiliza comprobantes de homologación en producción',async()=>{
 const services=await setup(),client=clientMock();await fiscalApi(request(issue),services,{config,client});
 const response=await fiscalApi(request(),services,{config:{...config,environment:'production'},client});assert.equal((await response.json()).invoices.length,0);
});
test('conexión ausente, sesión ausente y origen externo no emiten comprobantes',async()=>{
 const services=await setup(),client=clientMock();await assert.rejects(()=>fiscalApi(request(issue),services,{config:{...config,configured:false},client}),/configuración/);
 await assert.rejects(()=>fiscalApi(new Request(`https://sur.test/api/admin/fiscal?year=${year}`),services,{config,client}),/sesión/);
 const external=request(issue);external.headers.set('origin','https://other.test');await assert.rejects(()=>fiscalApi(external,services,{config,client}),/Origen/);assert.equal(client.calls,0);
});
test('XML rechaza entidades externas y conserva enteros largos sin pérdida de precisión',()=>{
 assert.throws(()=>readXML('<!DOCTYPE x [<!ENTITY x SYSTEM "file:///etc/passwd">]><x>&x;</x>'),/XML/);assert.equal(readXML('<x><CAE>70000000000001</CAE></x>').x.CAE,'70000000000001');
});
test('el firmador produce CMS adjunto verificable con OpenSSL y rechaza claves incorrectas',()=>{
 const directory=mkdtempSync(join(tmpdir(),'sur-cms-'));try{
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',join(directory,'key.pem'),'-out',join(directory,'cert.pem'),'-days','1','-subj','/CN=SoloPrueba'],{stdio:'ignore'});
  const cert=readFileSync(join(directory,'cert.pem')),key=readFileSync(join(directory,'key.pem')),cms=signTicketRequest({...config,certificate:cert.toString('base64'),privateKey:key.toString('base64')});writeFileSync(join(directory,'cms.der'),Buffer.from(cms,'base64'));
  const verified=execFileSync('openssl',['cms','-verify','-inform','DER','-in',join(directory,'cms.der'),'-noverify'],{stdio:['ignore','pipe','ignore']}).toString();assert.match(verified,/<service>wsfe<\/service>/);assert.match(verified,/<loginTicketRequest/);assert.throws(()=>signTicketRequest({...config,privateKey:'invalid'}),/certificado/);
 }finally{rmSync(directory,{recursive:true,force:true});}
});
for(const environment of ['homologation','production'])test(`WSAA exige SOAPAction vacío y verifica el punto de venta en ${environment}`,async()=>{
 const directory=mkdtempSync(join(tmpdir(),'sur-wsaa-'));try{
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',join(directory,'key.pem'),'-out',join(directory,'cert.pem'),'-days','1','-subj','/CN=SoloPrueba'],{stdio:'ignore'});
  const cfg={...config,environment,certificate:readFileSync(join(directory,'cert.pem')).toString('base64'),privateKey:readFileSync(join(directory,'key.pem')).toString('base64')},store=memory(),requests=[];
  const wsaa=environment==='production'?'https://wsaa.afip.gov.ar/ws/services/LoginCms':'https://wsaahomo.afip.gov.ar/ws/services/LoginCms',wsfe=environment==='production'?'https://servicios1.afip.gov.ar/wsfev1/service.asmx':'https://wswhomo.afip.gov.ar/wsfev1/service.asmx';
  const soap=(body,status=200)=>new Response(`<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body>${body}</soap:Body></soap:Envelope>`,{status,headers:{'Content-Type':'text/xml; charset=utf-8'}});
  const fetcher=async(url,options)=>{
   const headers=new Headers(options.headers);requests.push({url,headers});
   if(!headers.has('SOAPAction'))return soap('<soap:Fault><faultcode>soap:Client</faultcode><faultstring>no SOAPAction header!</faultstring></soap:Fault>',500);
   assert.equal(options.method,'POST');assert.equal(headers.get('Content-Type'),'text/xml; charset=utf-8');
   if(url===wsaa){
    assert.equal(headers.get('SOAPAction'),'""');assert.match(options.body,/<loginCms xmlns="http:\/\/wsaa\.view\.sua\.dvadac\.desein\.afip\.gov"><in0>/);
    const ticket=`<loginTicketResponse><header><expirationTime>${new Date(Date.now()+3600000).toISOString()}</expirationTime></header><credentials><token>token&lt;&amp;</token><sign>sign</sign></credentials></loginTicketResponse>`;
    return soap(`<loginCmsResponse><loginCmsReturn>${xmlEscape(ticket)}</loginCmsReturn></loginCmsResponse>`);
   }
   assert.equal(url,wsfe);assert.equal(headers.get('SOAPAction'),'"http://ar.gov.afip.dif.FEV1/FEParamGetPtosVenta"');assert.match(options.body,/<Token>token&lt;&amp;<\/Token>/);
   return soap(`<FEParamGetPtosVentaResponse><FEParamGetPtosVentaResult><ResultGet><PtoVenta><Nro>${cfg.pointOfSale}</Nro><Bloqueado>N</Bloqueado></PtoVenta></ResultGet></FEParamGetPtosVentaResult></FEParamGetPtosVentaResponse>`);
  };
  const client=createArcaClient({config:cfg,store,fetcher});
  for(let i=0;i<2;i++)assert.deepEqual(await client.checkConnection(),{connected:true,pointOfSale:cfg.pointOfSale,environment});
  assert.deepEqual(requests.map(request=>request.url),[wsaa,wsfe,wsfe]);
 }finally{rmSync(directory,{recursive:true,force:true});}
});
test('el cliente SOAP consulta numeración, no inventa CAE y codifica Factura C sin IVA',async()=>{
 const services=await setup();const certId=Buffer.from('fixture-cert').toString('base64'),cfg={...config,certificate:certId};const cacheKey='ticket/'+(await import('node:crypto')).createHash('sha256').update(cfg.environment+cfg.cuit+cfg.certificate).digest('hex');await services.fiscal.setJSON(cacheKey,{token:'token<&',sign:'sign',expiresAt:new Date(Date.now()+3600000).toISOString()});const requests=[];
 const fetcher=async(url,options)=>{requests.push({url,body:options.body});const method=options.body.includes('<FECompUltimoAutorizado ')?'FECompUltimoAutorizado':options.body.includes('<FECompConsultar ')?'FECompConsultar':'FECAESolicitar';assert.equal(new Headers(options.headers).get('SOAPAction'),'"http://ar.gov.afip.dif.FEV1/'+method+'"');const result=method==='FECompUltimoAutorizado'?'<CbteNro>0</CbteNro>':method==='FECompConsultar'?'<Errors><Err><Code>602</Code><Msg>No existe</Msg></Err></Errors>':'<FeDetResp><FECAEDetResponse><Resultado>A</Resultado><CAE>70000000000001</CAE><CAEFchVto>20991231</CAEFchVto></FECAEDetResponse></FeDetResp>';return new Response(`<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><${method}Response><${method}Result>${result}</${method}Result></${method}Response></soap:Body></soap:Envelope>`,{status:200});};
 const client=createArcaClient({config:cfg,store:services.fiscal,fetcher});assert.equal(await client.lastNumber(),0);assert.equal(await client.consult(1),null);const result=await client.authorize(buildFiscalDraft(sale,buyer,cfg),1);assert.equal(result.cae,'70000000000001');assert.match(requests[2].body,/<CbteTipo>11<\/CbteTipo>/);assert.match(requests[2].body,/<ImpIVA>0.00<\/ImpIVA>/);assert.match(requests[2].body,/<CondicionIVAReceptorId>5<\/CondicionIVAReceptorId>/);assert.match(requests[0].body,/token&lt;&amp;/);
});
test('PDF de prueba tiene QR, CAE y numeración; no se genera sin autorización',async()=>{
 const invoice={...buildFiscalDraft(sale,buyer,config),status:'authorized',environment:'homologation',number:1,cae:'70000000000001',caeExpiresOn:'20991231'};
 const bytes=await buildFiscalPdf(invoice);assert.equal(Buffer.from(bytes).subarray(0,4).toString(),'%PDF');assert.ok(bytes.length>3000);assert.equal(fiscalQRData(invoice).tipoCmp,11);assert.equal(fiscalQRData(invoice).importe,1234.56);await assert.rejects(()=>buildFiscalPdf({...invoice,status:'pending'}),/autorización/);
});

test('pendiente permite consultar sin reenviar ni reservar otro número y luego recuperar el CAE',async()=>{
 const services=await setup(),client=clientMock();let sent=0,last=0;
 client.lastNumber=async()=>{last++;return 0;};client.authorize=async()=>{sent++;throw Error('Respuesta interrumpida');};
 await assert.rejects(()=>fiscalApi(request(issue),services,{config,client}),/interrumpida/);
 const consult={action:'consult',saleId:sale.id,generation:'legacy'};
 const pending=await(await fiscalApi(request(consult),services,{config:{...config,enabled:false},client})).json();
 assert.equal(pending.invoice.status,'pending');assert.equal(pending.stillPending,true);assert.equal(pending.invoice.number,1);assert.equal(sent,1);assert.equal(last,1);
 const history=await(await fiscalApi(request(null,`https://sur.test/api/admin/fiscal?year=${year}&status=pending`),services,{config,client})).json();assert.equal(history.invoices.length,1);
 const draft=pending.invoice;
 client.consult=async()=>({CbteDesde:'1',CbteHasta:'1',ImpTotal:String(draft.totalCents/100),DocTipo:String(draft.buyer.documentType),DocNro:draft.buyer.document,CbteFch:draft.date.replaceAll('-',''),CodAutorizacion:'70000000000001',FchVto:'20991231'});
 const result=await(await fiscalApi(request(consult),services,{config,client})).json();assert.equal(result.invoice.status,'authorized');assert.equal(sent,1);assert.equal(last,1);assert.equal((await services.catalog.get('catalog')).fiscalPending,undefined);
 const all=await(await fiscalApi(request(null,`https://sur.test/api/admin/fiscal?year=${year}&status=all`),services,{config,client})).json();assert.equal(all.invoices.length,1);assert.equal(all.invoices[0].status,'authorized');
});

test('un rechazo queda visible en historial y movimientos, permite corregir y no protege el año como facturado',async()=>{
 const services=await setup(),client=clientMock();client.authorize=async()=>({rejected:true,message:'Documento del comprador incorrecto'});
 await assert.rejects(()=>fiscalApi(request(issue),services,{config,client}),/Documento/);
 const key=fiscalSaleKey(config.environment,'legacy',year,sale.id),saved=await services.fiscal.get(key);assert.equal(saved.status,'rejected');assert.equal(saved.generation,'legacy');assert.equal(saved.year,year);assert.ok(saved.rejectedAt);
 assert.equal(await services.fiscal.get(`protected/legacy/${year}`),null);assert.equal(await services.fiscal.get('has-invoices'),null);await guardFiscalMutation(services.fiscal,{action:'saveEntry',entry:sale},'legacy',year);
 const history=await(await fiscalApi(request(null,`https://sur.test/api/admin/fiscal?year=${year}&status=rejected`),services,{config,client})).json();assert.equal(history.invoices.length,1);assert.equal(history.invoices[0].message,'Documento del comprador incorrecto');
 const moves=await(await fiscalApi(request(null,`https://sur.test/api/admin/fiscal?year=${year}&scope=movements&generation=legacy`),services,{config,client})).json();assert.equal(moves.records[0].status,'rejected');assert.equal(moves.records[0].needsRecovery,false);
 const consult=await(await fiscalApi(request({action:'consult',saleId:sale.id,generation:'legacy'}),services,{config,client})).json();assert.equal(consult.invoice.status,'rejected');
 const approved=clientMock();const retry=await(await fiscalApi(request(issue),services,{config,client:approved})).json();assert.equal(retry.invoice.status,'authorized');assert.equal(approved.calls,1);
 const after=await(await fiscalApi(request(null,`https://sur.test/api/admin/fiscal?year=${year}&status=all`),services,{config,client:approved})).json();assert.equal(after.invoices.length,1);assert.equal(after.invoices[0].status,'authorized');
});

test('consultar una venta sin intento fiscal no emite ni toma numeración',async()=>{
 const services=await setup(),client=clientMock();client.lastNumber=async()=>assert.fail('No debe reservar números al consultar');
 await assert.rejects(()=>fiscalApi(request({action:'consult',saleId:sale.id,generation:'legacy'}),services,{config,client}),/no tiene una factura pendiente/);assert.equal(client.calls,0);assert.equal((await services.catalog.get('catalog')).fiscalPending,undefined);
});

test('un intento pendiente sin su reserva original no puede crear otra numeración',async()=>{
 const services=await setup(),client=clientMock(),key=fiscalSaleKey(config.environment,'legacy',year,sale.id);
 await services.fiscal.setJSON(key,{...buildFiscalDraft(sale,buyer,config),key,generation:'legacy',year,number:17,environment:config.environment,status:'pending'});
 client.lastNumber=async()=>assert.fail('No debe renumerar una factura pendiente');
 await assert.rejects(()=>fiscalApi(request(issue),services,{config,client}),error=>error.code==='FISCAL_PENDING_CONTEXT');assert.equal(client.calls,0);assert.equal((await services.fiscal.get(key)).number,17);
});
