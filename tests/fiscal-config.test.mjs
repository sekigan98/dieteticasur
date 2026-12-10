import test from 'node:test';
import assert from 'node:assert/strict';
import forge from 'node-forge';
import {createPrivateKey,X509Certificate} from 'node:crypto';
import {FISCAL_SETTINGS_KEY,sealFiscalSettings,openFiscalSettings,loadRuntimeArcaConfig,fiscalConfigApi} from '../lib/server/fiscal-config.mjs';
import {publicArcaConfig,createArcaClient} from '../lib/server/arca.mjs';
import {sessionCookie} from '../lib/server/security.mjs';
import {createHandler} from '../netlify/functions/sur-api.mjs';
import {fiscalApi} from '../lib/server/fiscal-api.mjs';
import {validCUIT} from '../lib/fiscal.mjs';
import {inventoryToday} from '../lib/inventory.mjs';
import {emptyFinance} from '../lib/finance.mjs';
import {emptyCatalog} from '../lib/server/store.mjs';
process.env.ADMIN_PASSWORD='clave-configuracion-local-pruebas';process.env.ADMIN_SESSION_SECRET='g'.repeat(64);
const env={ADMIN_SESSION_SECRET:process.env.ADMIN_SESSION_SECRET};
const cuit=Array.from({length:10},(_,i)=>'2012345678'+i).find(validCUIT);
const fields={cuit,pointOfSale:7,name:'Emisor de prueba',address:'Domicilio de prueba 123',iibb:'Exento',startedOn:'2020-01-01'};
const generated=forge.pki.rsa.generateKeyPair(2048);
function certificate(publicKey=generated.publicKey,days=1){const cert=forge.pki.createCertificate();cert.publicKey=publicKey;cert.serialNumber='01';cert.validity.notBefore=new Date(Date.now()-86400000);cert.validity.notAfter=new Date(Date.now()+days*86400000);cert.setSubject([{name:'commonName',value:'Certificado solo de pruebas'}]);cert.setIssuer([{name:'commonName',value:'Emisor solo de pruebas'}]);cert.sign(generated.privateKey,forge.md.sha256.create());return forge.pki.certificateToPem(cert);}
const pair={certificateBase64:Buffer.from(certificate()).toString('base64'),privateKeyBase64:Buffer.from(forge.pki.privateKeyToPem(generated.privateKey)).toString('base64')};
function memory(){const values=new Map();return{values,async get(key){return structuredClone(values.get(key)?.data??null);},async getWithMetadata(key){return structuredClone(values.get(key)??null);},async setJSON(key,data,options={}){const old=values.get(key);if(options.onlyIfNew&&old||options.onlyIfMatch&&old?.etag!==options.onlyIfMatch)return{modified:false};const etag=crypto.randomUUID();values.set(key,{data:structuredClone(data),etag});return{modified:true,etag};}};}
async function setup(){const services={fiscal:memory(),catalog:memory(),finance:memory()};await services.catalog.setJSON('catalog',emptyCatalog());return services;}
function request(body,environment){const req=new Request('https://sur.test/api/admin/fiscal-config'+(environment?'?environment='+environment:''),{method:body?'POST':'GET',headers:{'content-type':'application/json',origin:'https://sur.test'},...(body?{body:JSON.stringify(body)}:{})});return new Request(req,{headers:{...Object.fromEntries(req.headers),cookie:sessionCookie(req).split(';')[0]}});}
const clientFactory=({config})=>({async checkConnection(){assert.equal(config.configured,true);assert.ok(config.privateKey);return{connected:true};}});
async function call(services,body,environment){return(await fiscalConfigApi(request(body,environment),services,{env,clientFactory})).json();}
const save=(version='initial',environment='homologation',settings={...fields,...pair})=>({action:'save',environment,version,settings});

test('cifrado AES-GCM no revela datos y detecta manipulación o cambio de clave',()=>{
 const state={activeEnvironment:'homologation',profiles:{homologation:{privateKey:'secreto-de-prueba',name:'Privado'}}};
 const sealed=sealFiscalSettings(state,env);assert.equal(JSON.stringify(sealed).includes('secreto-de-prueba'),false);assert.deepEqual(openFiscalSettings(sealed,env),state);assert.notEqual(sealed.iv,sealFiscalSettings(state,env).iv);
 assert.throws(()=>openFiscalSettings({...sealed,tag:Buffer.alloc(16).toString('base64')},env),/configuración protegida/);assert.throws(()=>openFiscalSettings(sealed,{ADMIN_SESSION_SECRET:'x'.repeat(64)}),/configuración protegida/);
});
test('guardar credenciales cifra todo el registro y devuelve solamente indicadores y metadatos',async()=>{
 const services=await setup(),result=await call(services,save());
 assert.equal(result.config.cuit,cuit);assert.equal(result.config.configured,true);assert.equal(result.config.enabled,false);assert.equal(result.hasPrivateKey,true);assert.ok(result.certificate.validTo);
 const publicJSON=JSON.stringify(result);assert.equal(publicJSON.includes(pair.privateKeyBase64),false);assert.equal(publicJSON.includes(pair.certificateBase64),false);assert.equal(publicJSON.includes('PRIVATE KEY'),false);
 const stored=await services.fiscal.get(FISCAL_SETTINGS_KEY);assert.equal(JSON.stringify(stored).includes(cuit),false);assert.equal(JSON.stringify(stored).includes('PRIVATE KEY'),false);assert.equal(JSON.stringify(stored).includes(pair.privateKeyBase64),false);
 const runtime=await loadRuntimeArcaConfig(services.fiscal,env);assert.equal(runtime.cuit,cuit);assert.ok(runtime.privateKey);assert.equal(publicArcaConfig(runtime).settingsVersion,undefined);
});
test('sin archivos nuevos conserva las credenciales y rechaza certificado ajeno, vencido o enorme',async()=>{
 const services=await setup();const first=await call(services,save()),old=await loadRuntimeArcaConfig(services.fiscal,env);
 const second=await call(services,save(first.version,'homologation',{...fields,address:'Otro domicilio'}));assert.equal((await loadRuntimeArcaConfig(services.fiscal,env)).privateKey,old.privateKey);assert.equal(second.hasCertificate,true);
 await assert.rejects(()=>call(services,save(second.version,'homologation',{...fields,certificateBase64:Buffer.from('No es un certificado').toString('base64')})),/no coinciden/);
 await assert.rejects(()=>call(services,save(second.version,'homologation',{...fields,certificateBase64:Buffer.from(certificate(generated.publicKey,-.1)).toString('base64')})),/no coinciden/);
 await assert.rejects(()=>call(services,save(second.version,'homologation',{...fields,certificateBase64:'A'.repeat(45001)})),/32 KB/);
 assert.equal((await call(services)).version,second.version);
});
test('producción exige comprobación de conexión de esa configuración y confirmación explícita',async()=>{
 const services=await setup(),saved=await call(services,save('initial','production'));
 await assert.rejects(()=>call(services,{action:'activate',environment:'production',version:saved.version,enabled:true,confirmProduction:true,canActivate:true}),/Probá la conexión/);
 const tested=await call(services,{action:'testConnection',environment:'production',version:saved.version});assert.equal(tested.canActivate,true);
 await assert.rejects(()=>call(services,{action:'activate',environment:'production',version:tested.version,enabled:true}),/facturas reales/);
 const active=await call(services,{action:'activate',environment:'production',version:tested.version,enabled:true,confirmProduction:true});assert.equal(active.activeEnvironment,'production');assert.equal((await loadRuntimeArcaConfig(services.fiscal,env)).enabled,true);
 const paused=await call(services,{action:'activate',environment:'production',version:active.version,enabled:false});assert.equal(paused.config.enabled,false);
});
test('cambiar datos invalida la comprobación y pausa la emisión; una prueba fallida no habilita',async()=>{
 const services=await setup(),saved=await call(services,save());const tested=await call(services,{action:'testConnection',environment:'homologation',version:saved.version});const active=await call(services,{action:'activate',environment:'homologation',version:tested.version,enabled:true});
 const modified=await call(services,save(active.version,'homologation',{...fields,pointOfSale:8,enabled:true,verification:{}}));assert.equal(modified.config.enabled,false);assert.equal(modified.canActivate,false);
 await assert.rejects(()=>fiscalConfigApi(request({action:'testConnection',environment:'homologation',version:modified.version}),services,{env,clientFactory:()=>({async checkConnection(){throw new Error('ARCA no habilitó el punto');}})}),/no habilitó/);
 assert.equal((await call(services)).version,modified.version);assert.equal((await call(services)).canActivate,false);
});
test('las pruebas y producción conservan sus propios certificados y su activación es explícita',async()=>{
 const services=await setup(),homo=await call(services,save()),prod=await call(services,save(homo.version,'production',{...fields,pointOfSale:21,...pair}));
 assert.equal(prod.activeEnvironment,'homologation');assert.equal((await call(services,undefined,'homologation')).config.pointOfSale,7);assert.equal((await call(services,undefined,'production')).config.pointOfSale,21);assert.equal((await loadRuntimeArcaConfig(services.fiscal,env)).pointOfSale,7);
});
test('el aviso de homologación se conserva sin verificar ni activar producción',async()=>{
 const services=await setup(),saved=await call(services,save()),warning='Consulta de numeración verificada solo para pruebas.';
 const result=await(await fiscalConfigApi(request({action:'testConnection',environment:'homologation',version:saved.version}),services,{env,clientFactory:()=>({async checkConnection(){return{connected:true,warning};}})})).json();
 assert.equal(result.connectionWarning,warning);assert.equal(result.canActivate,true);assert.equal(result.config.enabled,false);assert.equal((await call(services)).connectionWarning,warning);
 assert.equal((await call(services,undefined,'production')).canActivate,false);assert.equal(result.activeEnvironment,'homologation');
 const catalog=await services.catalog.get('catalog');assert.equal(catalog.fiscalPending,undefined);assert.equal(catalog.fiscalSettingsLock,undefined);assert.equal(services.finance.values.size,0);assert.equal([...services.fiscal.values.keys()].some(key=>key.startsWith('ledger/')||key.startsWith('invoice/')),false);
 const changed=await call(services,save(result.version,'homologation',{...fields,pointOfSale:8}));assert.equal(changed.connectionWarning,null);assert.equal(changed.canActivate,false);
});
test('un timeout al probar conexión devuelve la etapa y deja intactas las ventas y la activación',async()=>{
 const services=await setup(),saved=await call(services,save('initial','production'));
 await assert.rejects(()=>fiscalConfigApi(request({action:'testConnection',environment:'production',version:saved.version}),services,{env,clientFactory:({config,store})=>createArcaClient({config,store,fetcher:async()=>{throw new DOMException('Solo prueba de timeout','TimeoutError');}})}),e=>e.code==='ARCA_COMMUNICATION'&&e.details.service==='WSAA'&&!e.message.includes('pendiente'));
 const current=await call(services,undefined,'production');assert.equal(current.version,saved.version);assert.equal(current.config.enabled,false);assert.equal(current.canActivate,false);assert.equal(current.lastCheckedAt,null);assert.equal(current.activeEnvironment,'homologation');
 const catalog=await services.catalog.get('catalog');assert.equal(catalog.fiscalPending,undefined);assert.equal(catalog.fiscalSettingsLock,undefined);assert.equal(services.finance.values.size,0);
});
test('generar CSR conserva la clave cifrada y permite cargar únicamente el certificado devuelto por ARCA',async()=>{
 const services=await setup(),saved=await call(services,save('initial','homologation',fields));
 const generatedCSR=await call(services,{action:'generateCSR',environment:'homologation',version:saved.version});assert.ok(generatedCSR.csr.includes('CERTIFICATE REQUEST'));assert.equal(JSON.stringify(generatedCSR).includes('PRIVATE KEY'),false);
 const csr=forge.pki.certificationRequestFromPem(generatedCSR.csr);assert.equal(csr.verify(),true);assert.equal(csr.subject.attributes.find(attribute=>attribute.type==='2.5.4.5').value,'CUIT '+cuit);
 const again=await call(services,{action:'generateCSR',environment:'homologation',version:generatedCSR.version});assert.equal(again.csr,generatedCSR.csr);
 const cert=forge.pki.createCertificate();cert.publicKey=csr.publicKey;cert.serialNumber='02';cert.validity.notBefore=new Date(Date.now()-60000);cert.validity.notAfter=new Date(Date.now()+86400000);cert.setSubject(csr.subject.attributes);cert.setIssuer([{name:'commonName',value:'Autoridad de prueba'}]);cert.sign(generated.privateKey,forge.md.sha256.create());
 const result=await call(services,save(again.version,'homologation',{...fields,certificateBase64:Buffer.from(forge.pki.certificateToPem(cert)).toString('base64')}));assert.equal(result.hasPrivateKey,true);assert.equal(result.config.configured,true);assert.equal(result.pendingCSR,null);
 const runtime=await loadRuntimeArcaConfig(services.fiscal,env);assert.equal(new X509Certificate(Buffer.from(runtime.certificate,'base64')).checkPrivateKey(createPrivateKey(Buffer.from(runtime.privateKey,'base64'))),true);
});
test('acepta certificado CRT binario sin exponer el PEM al devolver la configuración',async()=>{
 const services=await setup(),der=new X509Certificate(Buffer.from(pair.certificateBase64,'base64')).raw;
 const result=await call(services,save('initial','homologation',{...fields,...pair,certificateBase64:der.toString('base64')}));assert.equal(result.hasCertificate,true);assert.equal(result.config.configured,true);
});
test('configuración requiere sesión, rechaza origen externo y no revela claves a visitantes',async()=>{
 const services=await setup(),handler=createHandler(()=>services);assert.equal((await handler(new Request('https://sur.test/api/admin/fiscal-config'))).status,401);
 const cross=request(save());cross.headers.set('origin','https://otro.test');await assert.rejects(()=>fiscalConfigApi(cross,services,{env}),/Origen/);
 const unauth=new Request('https://sur.test/api/admin/fiscal-config',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(save())});assert.equal((await handler(unauth)).status,401);
 await call(services,save());const response=await handler(new Request('https://sur.test/api/catalog')),catalog=await response.json();assert.equal(JSON.stringify(catalog).includes('PRIVATE KEY'),false);assert.equal(catalog.fiscalSettingsLock,undefined);
});
test('una factura pendiente bloquea cambios de emisor, certificado y ambiente',async()=>{
 const services=await setup(),catalog=await services.catalog.get('catalog');await services.catalog.setJSON('catalog',{...catalog,fiscalPending:{key:'pending',saleId:'sale'}});
 await assert.rejects(()=>call(services,save()),/factura pendiente/);assert.equal(await services.fiscal.get(FISCAL_SETTINGS_KEY),null);
});
test('una factura pendiente sin solicitud en curso permite renovar credenciales del mismo emisor',async()=>{
 const services=await setup(),saved=await call(services,save()),catalog=await services.catalog.get('catalog');
 await services.catalog.setJSON('catalog',{...catalog,fiscalPending:{key:'pending',saleId:'sale',environment:'homologation',busyUntil:0}});
 await assert.rejects(()=>call(services,save(saved.version,'homologation',{...fields,pointOfSale:99,...pair})),/mismo emisor/);
 await assert.rejects(()=>call(services,save(saved.version,'production')),/factura pendiente/);
 const renewed=await call(services,save(saved.version,'homologation',{...fields,...pair}));assert.equal(renewed.config.pointOfSale,7);assert.equal((await services.catalog.get('catalog')).fiscalPending.key,'pending');
 const tested=await call(services,{action:'testConnection',environment:'homologation',version:renewed.version});await call(services,{action:'activate',environment:'homologation',version:tested.version,enabled:true});
 assert.equal((await loadRuntimeArcaConfig(services.fiscal,env)).enabled,true);assert.equal((await services.catalog.get('catalog')).fiscalPending.key,'pending');
});
test('dos guardados con la misma versión no se pisan y una versión vieja se rechaza',async()=>{
 const services=await setup(),results=await Promise.allSettled([call(services,save()),call(services,save())]);assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(results.filter(r=>r.status==='rejected'&&r.reason.status===409).length,1);
 await assert.rejects(()=>call(services,save()),/cambió/);assert.equal((await services.catalog.get('catalog')).fiscalSettingsLock,undefined);
});
test('si cambia la clave de protección se conserva el registro y falla de forma segura',async()=>{
 const services=await setup();await call(services,save());const original=await services.fiscal.get(FISCAL_SETTINGS_KEY);
 await assert.rejects(()=>fiscalConfigApi(request(save(original.version)),services,{env:{ADMIN_SESSION_SECRET:'otro-secreto'.repeat(8)}}),/configuración protegida/);assert.deepEqual(await services.fiscal.get(FISCAL_SETTINGS_KEY),original);assert.equal((await services.catalog.get('catalog')).fiscalSettingsLock,undefined);
});
test('una factura no puede iniciar mientras se verifica la configuración',async()=>{
 const services=await setup(),saved=await call(services,save());let finish,entered;const started=new Promise(r=>entered=r),wait=new Promise(r=>finish=r);
 const testing=fiscalConfigApi(request({action:'testConnection',environment:'homologation',version:saved.version}),services,{env,clientFactory:()=>({async checkConnection(){entered();await wait;return{connected:true};}})});await started;
 const now=inventoryToday(),year=Number(now.slice(0,4)),req=new Request(`https://sur.test/api/admin/fiscal?year=${year}`,{method:'POST',headers:{cookie:sessionCookie(new Request('https://sur.test')).split(';')[0],origin:'https://sur.test','content-type':'application/json'},body:JSON.stringify({action:'issue',saleId:'sale',automatic:true})});
 await assert.rejects(()=>fiscalApi(req,services),/configuración fiscal se está actualizando/);finish();await testing;assert.equal((await services.catalog.get('catalog')).fiscalSettingsLock,undefined);
});
test('la configuración guardada se usa para facturar y no se envían claves al navegador',async()=>{
 const services=await setup(),saved=await call(services,save()),tested=await call(services,{action:'testConnection',environment:'homologation',version:saved.version});await call(services,{action:'activate',environment:'homologation',version:tested.version,enabled:true});
 const date=inventoryToday(),year=Number(date.slice(0,4));await services.finance.setJSON(`year-${year}`,{...emptyFinance(year),version:'v',entries:[{id:'sale',kind:'sale',precision:'day',saleScope:'single',date,amountCents:10000,items:[],title:'Venta guardada'}]});
 let issued=0;const client={async lastNumber(){return 0;},async consult(){return null;},async authorize(draft){issued++;assert.equal(draft.issuer.pointOfSale,7);assert.equal(draft.issuer.cuit,cuit);return{cae:'70000000000001',caeExpiresOn:'20991231'};}};
 const req=new Request(`https://sur.test/api/admin/fiscal?year=${year}`,{method:'POST',headers:{cookie:sessionCookie(new Request('https://sur.test')).split(';')[0],origin:'https://sur.test','content-type':'application/json'},body:JSON.stringify({action:'issue',saleId:'sale',automatic:true})});
 const response=await fiscalApi(req,services,{client}),body=await response.json();assert.equal(body.invoice.status,'authorized');assert.equal(issued,1);assert.equal(JSON.stringify(body).includes('PRIVATE KEY'),false);
});
test('las credenciales configuradas previamente en el servidor se conservan al migrar al panel',async()=>{
 const services=await setup(),legacyEnv={...env,ARCA_ENVIRONMENT:'production',ARCA_ENABLED:'true',ARCA_CUIT:cuit,ARCA_POINT_OF_SALE:'7',ARCA_LEGAL_NAME:fields.name,ARCA_ADDRESS:fields.address,ARCA_IIBB:fields.iibb,ARCA_STARTED_ON:fields.startedOn,ARCA_CERT_BASE64:pair.certificateBase64,ARCA_KEY_BASE64:pair.privateKeyBase64};
 const before=await loadRuntimeArcaConfig(services.fiscal,legacyEnv);assert.equal(before.enabled,true);assert.equal(before.environment,'production');
 const response=await fiscalConfigApi(request(save('initial','production',fields)),services,{env:legacyEnv});assert.equal((await response.json()).hasPrivateKey,true);
 const after=await loadRuntimeArcaConfig(services.fiscal,env);assert.equal(after.privateKey,before.privateKey);assert.equal(after.environment,'production');assert.equal(after.enabled,false);
});
test('una comprobación vencida no permite activar producción y un cambio concurrente invalida la emisión',async()=>{
 const services=await setup(),saved=await call(services,save()),tested=await call(services,{action:'testConnection',environment:'homologation',version:saved.version});
 let record=await services.fiscal.get(FISCAL_SETTINGS_KEY),state=openFiscalSettings(record.envelope,env);state.profiles.homologation.verification.checkedAt=new Date(Date.now()-31*60000).toISOString();await services.fiscal.setJSON(FISCAL_SETTINGS_KEY,{...record,envelope:sealFiscalSettings(state,env)});
 await assert.rejects(()=>call(services,{action:'activate',environment:'homologation',version:tested.version,enabled:true}),/Probá la conexión/);
 const refreshed=await call(services,{action:'testConnection',environment:'homologation',version:tested.version});await call(services,{action:'activate',environment:'homologation',version:refreshed.version,enabled:true});
 const write=services.catalog.setJSON.bind(services.catalog);let changed=false;
 services.catalog.setJSON=async(key,data,options)=>{const result=await write(key,data,options);if(result.modified&&data.fiscalPending&&!changed){changed=true;record=await services.fiscal.get(FISCAL_SETTINGS_KEY);await services.fiscal.setJSON(FISCAL_SETTINGS_KEY,{...record,version:crypto.randomUUID()});}return result;};
 const year=Number(inventoryToday().slice(0,4)),req=new Request(`https://sur.test/api/admin/fiscal?year=${year}`,{method:'POST',headers:{cookie:sessionCookie(new Request('https://sur.test')).split(';')[0],origin:'https://sur.test','content-type':'application/json'},body:JSON.stringify({action:'issue',saleId:'sale',automatic:true})});let calls=0;
 await assert.rejects(()=>fiscalApi(req,services,{client:{async lastNumber(){calls++;return 0;}}}),/configuración fiscal cambió/);assert.equal(calls,0);assert.equal((await services.catalog.get('catalog')).fiscalPending,undefined);
});
