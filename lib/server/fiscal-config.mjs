import {createCipheriv,createDecipheriv,createHash,createPrivateKey,generateKeyPair,hkdfSync,randomBytes,randomUUID,X509Certificate} from 'node:crypto';
import {promisify} from 'node:util';
import forge from 'node-forge';
import {arcaConfig,publicArcaConfig,createArcaClient} from './arca.mjs';
import {validCUIT,consumerFinalIdentificationThresholdCents} from '../fiscal.mjs';
import {validDate} from '../inventory.mjs';
import {emptyCatalog} from './store.mjs';
import {bodyJSON,requireAdmin,HttpError,json} from './security.mjs';

export const FISCAL_SETTINGS_KEY='settings/arca-v1';
const aad=Buffer.from('dietetica-sur/arca-settings/v1');
const environments=['homologation','production'];
const proofLifetime=30*60000;
const keyPair=promisify(generateKeyPair);
const validEnvironment=value=>{if(!environments.includes(value))throw new HttpError(400,'Elegí Pruebas o Producción.');return value;};
function encryptionKey(env,salt){
  const secret=env.ARCA_CONFIG_ENCRYPTION_KEY||env.ADMIN_SESSION_SECRET||'';
  if(secret.length<32)throw new HttpError(503,'Falta configurar la protección privada del panel en el servidor.');
  return Buffer.from(hkdfSync('sha256',Buffer.from(secret),salt,aad,32));
}
export function sealFiscalSettings(state,env=process.env){
  const salt=randomBytes(16),iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',encryptionKey(env,salt),iv);cipher.setAAD(aad);
  const bytes=Buffer.concat([cipher.update(JSON.stringify(state),'utf8'),cipher.final()]);
  return {v:1,salt:salt.toString('base64'),iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),ciphertext:bytes.toString('base64')};
}
export function openFiscalSettings(envelope,env=process.env){
  try{
    if(envelope?.v!==1)throw new Error('version');
    const salt=Buffer.from(envelope.salt,'base64'),iv=Buffer.from(envelope.iv,'base64'),tag=Buffer.from(envelope.tag,'base64');
    if(salt.length!==16||iv.length!==12||tag.length!==16)throw new Error('format');
    const decipher=createDecipheriv('aes-256-gcm',encryptionKey(env,salt),iv);decipher.setAAD(aad);decipher.setAuthTag(tag);
    const state=JSON.parse(Buffer.concat([decipher.update(Buffer.from(envelope.ciphertext,'base64')),decipher.final()]).toString('utf8'));
    if(!environments.includes(state.activeEnvironment)||!state.profiles||typeof state.profiles!=='object')throw new Error('state');
    return state;
  }catch{throw new HttpError(503,'No se pudo abrir la configuración protegida de ARCA. Revisá la clave de protección del servidor; no se reemplazaron los datos guardados.');}
}
async function readState(store,env){
  const entry=await store.getWithMetadata(FISCAL_SETTINGS_KEY,{type:'json'});
  return {entry,version:entry?.data.version||'initial',state:entry?openFiscalSettings(entry.data.envelope,env):{activeEnvironment:environments.includes(env.ARCA_ENVIRONMENT)?env.ARCA_ENVIRONMENT:'homologation',profiles:{}}};
}
function profileConfig(profile,environment){
  return arcaConfig({ARCA_ENVIRONMENT:environment,ARCA_ENABLED:profile.enabled?'true':'false',ARCA_CUIT:profile.cuit||'',ARCA_POINT_OF_SALE:String(profile.pointOfSale||''),ARCA_LEGAL_NAME:profile.name||'',ARCA_ADDRESS:profile.address||'',ARCA_IIBB:profile.iibb||'',ARCA_STARTED_ON:profile.startedOn||'',ARCA_CERT_BASE64:profile.certificate||'',ARCA_KEY_BASE64:profile.privateKey||'',ARCA_CONSUMER_FINAL_LIMIT_PESOS:String((profile.identificationThresholdCents??consumerFinalIdentificationThresholdCents)/100)});
}
function profileFor(state,environment,env){
  if(state.profiles[environment])return structuredClone(state.profiles[environment]);
  const fromEnv=arcaConfig({...env,ARCA_ENVIRONMENT:environment});
  if(environment!==(env.ARCA_ENVIRONMENT||'homologation'))return {enabled:false,identificationThresholdCents:fromEnv.identificationThresholdCents};
  return {...fromEnv,enabled:fromEnv.enabled};
}
const profileFingerprint=(profile,environment)=>createHash('sha256').update(JSON.stringify({environment,cuit:profile.cuit,pointOfSale:profile.pointOfSale,name:profile.name,address:profile.address,iibb:profile.iibb,startedOn:profile.startedOn,certificate:profile.certificate,privateKey:profile.privateKey,identificationThresholdCents:profile.identificationThresholdCents??consumerFinalIdentificationThresholdCents})).digest('hex');
export function certificateDetails(base64){
  if(!base64)return null;
  try{const cert=new X509Certificate(Buffer.from(base64,'base64'));return {fingerprint:cert.fingerprint256,validFrom:new Date(cert.validFrom).toISOString(),validTo:new Date(cert.validTo).toISOString()};}catch{return null;}
}
export function normalizeCredentials(certificate,privateKey,now=Date.now()){
  try{
    const cert=new X509Certificate(Buffer.from(certificate,'base64')),key=createPrivateKey(Buffer.from(privateKey,'base64'));
    if(key.asymmetricKeyType!=='rsa'||key.asymmetricKeyDetails.modulusLength<2048||!cert.checkPrivateKey(key))throw new Error('pair');
    if(Date.parse(cert.validFrom)>now||Date.parse(cert.validTo)<=now)throw new Error('dates');
    return {certificate:Buffer.from(cert.toString()).toString('base64'),privateKey:Buffer.from(key.export({type:'pkcs1',format:'pem'})).toString('base64')};
  }catch{throw new HttpError(400,'El certificado y la clave deben ser válidos, estar vigentes y corresponder entre sí. Usá un certificado PEM/CRT y una clave RSA PEM sin contraseña de al menos 2048 bits.');}
}
function verified(profile,environment){return profile.verification?.fingerprint===profileFingerprint(profile,environment)&&Date.parse(profile.verification?.checkedAt)>Date.now()-proofLifetime;}
function responseData(record,environment,env){
  const profile=profileFor(record.state,environment,env),config=profileConfig(profile,environment);
  return {version:record.version,activeEnvironment:record.state.activeEnvironment,config:publicArcaConfig(config),hasCertificate:!!profile.certificate,hasPrivateKey:!!profile.privateKey,certificate:certificateDetails(profile.certificate),canActivate:config.configured&&verified(profile,environment),lastCheckedAt:profile.verification?.checkedAt||null,connectionWarning:verified(profile,environment)?profile.verification?.warning||null:null,pendingCSR:profile.pendingCSR?{csr:profile.pendingCSR.csr,createdAt:profile.pendingCSR.createdAt,cuit:profile.pendingCSR.cuit}:null};
}
export async function loadRuntimeArcaConfig(store,env=process.env){
  const record=await readState(store,env),environment=record.state.activeEnvironment,profile=profileFor(record.state,environment,env),config=profileConfig(profile,environment);
  if(profile.certificate&&profile.privateKey){const details=certificateDetails(profile.certificate);if(!details||Date.parse(details.validTo)<=Date.now()||Date.parse(details.validFrom)>Date.now()){config.configured=false;config.missing=[...config.missing,'ARCA_CERT_BASE64'];}}
  return {...config,settingsVersion:record.version};
}
async function acquireSettingsLock(catalogStore,environment){
  const old=await catalogStore.getWithMetadata('catalog',{type:'json'}),catalog=old?.data||emptyCatalog();
  if(catalog.fiscalPending&&(catalog.fiscalPending.environment!==environment||catalog.fiscalPending.busyUntil>Date.now()))throw new HttpError(409,'Hay una factura pendiente. Esperá su resultado antes de cambiar de emisor o ambiente.');
  if(catalog.inventoryPending)throw new HttpError(409,'Hay una venta guardándose. Volvé a intentar al terminar.');
  if(catalog.fiscalSettingsLock?.until>Date.now())throw new HttpError(409,'La configuración se está actualizando desde otra ventana. Esperá y actualizá.');
  const id=randomUUID(),result=await catalogStore.setJSON('catalog',{...catalog,fiscalSettingsLock:{id,until:Date.now()+120000}},old?{onlyIfMatch:old.etag}:{onlyIfNew:true});
  if(!result.modified)throw new HttpError(409,'Los datos cambiaron al iniciar la configuración. Actualizá y reintentá.');return {id,pending:catalog.fiscalPending||null};
}
async function releaseSettingsLock(store,id){
  for(let i=0;i<8;i++){const old=await store.getWithMetadata('catalog',{type:'json'});if(old?.data.fiscalSettingsLock?.id!==id)return;const next={...old.data};delete next.fiscalSettingsLock;if((await store.setJSON('catalog',next,{onlyIfMatch:old.etag})).modified)return;}
  throw new HttpError(409,'La configuración se guardó. Actualizá en unos momentos para continuar.');
}
const cleanText=(value,max)=>{const text=String(value||'').trim();if(text.length>max||/[\u0000-\u001f]/.test(text))throw new HttpError(400,'Revisá la longitud y el formato de los datos del emisor.');return text;};
function uploaded(value){
  if(value===undefined||value==='')return '';
  if(typeof value!=='string'||value.length>45000||!/^[A-Za-z0-9+/]+={0,2}$/.test(value)||Buffer.from(value,'base64').length>32768)throw new HttpError(400,'El archivo de credenciales debe pesar menos de 32 KB.');return value;
}
function updateProfile(old,input,environment){
  const profile={...old,cuit:cleanText(input.cuit,20).replace(/[-\s]/g,''),pointOfSale:Number(input.pointOfSale||0),name:cleanText(input.name,120),address:cleanText(input.address,200),iibb:cleanText(input.iibb,80),startedOn:cleanText(input.startedOn,10)};
  if(profile.cuit&&!validCUIT(profile.cuit))throw new HttpError(400,'Ingresá un CUIT válido.');
  if(profile.pointOfSale!==0&&(!Number.isInteger(profile.pointOfSale)||profile.pointOfSale<1||profile.pointOfSale>99998))throw new HttpError(400,'El punto de venta debe ser un número entre 1 y 99998.');
  if(profile.startedOn&&!validDate(profile.startedOn))throw new HttpError(400,'Revisá la fecha de inicio de actividades.');
  const cert=uploaded(input.certificateBase64),key=uploaded(input.privateKeyBase64);
  if(cert||key){
    const nextCertificate=cert||old.certificate;
    const keys=key?[key]:[old.pendingCSR?.privateKey,old.privateKey].filter(Boolean);let normalized;
    for(const candidate of keys){try{normalized=normalizeCredentials(nextCertificate,candidate);break;}catch{/* Puede ser la renovación de una clave que ya estaba guardada. */}}
    if(!normalized)throw new HttpError(400,'El certificado y la clave no coinciden o no están vigentes. Si generaste la solicitud desde este panel, cargá el certificado emitido para esa misma solicitud.');
    Object.assign(profile,normalized);delete profile.pendingCSR;
  }
  if(profile.verification?.fingerprint!==profileFingerprint(profile,environment)){profile.enabled=false;delete profile.verification;}
  return profile;
}
export async function fiscalConfigApi(req,services,{env=process.env,clientFactory}={}){
  requireAdmin(req);const store=services.fiscal;if(!store)throw new HttpError(503,'La configuración fiscal no está disponible.');
  const url=new URL(req.url);
  if(req.method==='GET'){const record=await readState(store,env),environment=validEnvironment(url.searchParams.get('environment')||record.state.activeEnvironment);return json(responseData(record,environment,env));}
  if(req.method!=='POST')throw new HttpError(405,'Método no permitido.');
  const body=await bodyJSON(req,100000),environment=validEnvironment(body.environment);
  if(!['save','testConnection','activate','generateCSR'].includes(body.action))throw new HttpError(400,'Operación de configuración inválida.');
  const lock=await acquireSettingsLock(services.catalog,environment);
  try{
    const record=await readState(store,env);if(record.version!==body.version)throw new HttpError(409,'La configuración cambió desde otra ventana. Actualizá antes de guardar.');
    const state=structuredClone(record.state);let profile=profileFor(state,environment,env);let extra={};
    if(body.action==='save'){
      const updated=updateProfile(profile,body.settings||{},environment);
      if(lock.pending&&['cuit','pointOfSale','name','address','iibb','startedOn'].some(name=>String(updated[name]||'')!==String(profile[name]||'')))throw new HttpError(409,'Hay una factura pendiente: solo podés renovar las credenciales del mismo emisor y punto de venta, conservando sus datos.');
      profile=updated;
    }
    if(body.action==='testConnection'){
      const config=profileConfig(profile,environment);if(!config.configured)throw new HttpError(400,'Completá y guardá los datos y el certificado antes de probar la conexión.');normalizeCredentials(profile.certificate,profile.privateKey);
      const client=clientFactory?clientFactory({config,store}):createArcaClient({config,store});const connection=await client.checkConnection();
      const warning=environment==='homologation'&&typeof connection?.warning==='string'?connection.warning.slice(0,600):'';
      profile.verification={fingerprint:profileFingerprint(profile,environment),checkedAt:new Date().toISOString(),...(warning?{warning}:{})};
    }
    if(body.action==='activate'){
      if(typeof body.enabled!=='boolean')throw new HttpError(400,'Indicá si querés habilitar o pausar la emisión.');
      if(body.enabled){
        const config=profileConfig(profile,environment);if(!config.configured||!verified(profile,environment))throw new HttpError(400,'Probá la conexión con esta configuración antes de habilitar la emisión.');normalizeCredentials(profile.certificate,profile.privateKey);
        if(environment==='production'&&body.confirmProduction!==true)throw new HttpError(400,'Confirmá que querés emitir facturas reales con estos datos.');
      }
      profile.enabled=body.enabled;state.activeEnvironment=environment;
    }
    if(body.action==='generateCSR'){
      if(!validCUIT(profile.cuit)||!profile.name)throw new HttpError(400,'Guardá primero el CUIT y la razón social del emisor.');
      if(profile.pendingCSR&&profile.pendingCSR.cuit!==profile.cuit&&body.replacePendingCSR!==true)throw new HttpError(400,'La solicitud pendiente corresponde a otro CUIT. Generá otra solicitud para el emisor actual.');
      if(!profile.pendingCSR||body.replacePendingCSR===true){
        const keys=await keyPair('rsa',{modulusLength:2048,publicKeyEncoding:{type:'spki',format:'pem'},privateKeyEncoding:{type:'pkcs1',format:'pem'}}),csr=forge.pki.createCertificationRequest();csr.publicKey=forge.pki.publicKeyFromPem(keys.publicKey);csr.setSubject([{name:'countryName',value:'AR'},{name:'organizationName',value:profile.name},{name:'commonName',value:'dietetica-sur'},{name:'serialNumber',value:'CUIT '+profile.cuit}]);csr.sign(forge.pki.privateKeyFromPem(keys.privateKey),forge.md.sha256.create());
        profile.pendingCSR={privateKey:Buffer.from(keys.privateKey).toString('base64'),csr:forge.pki.certificationRequestToPem(csr),createdAt:new Date().toISOString(),cuit:profile.cuit};
      }
      extra={csr:profile.pendingCSR.csr};
    }
    state.profiles[environment]=profile;state.updatedAt=new Date().toISOString();
    state.history=[...(state.history||[]),{at:state.updatedAt,action:body.action,environment}].slice(-30);
    const version=randomUUID(),data={version,envelope:sealFiscalSettings(state,env),updatedAt:state.updatedAt};
    const result=await store.setJSON(FISCAL_SETTINGS_KEY,data,record.entry?{onlyIfMatch:record.entry.etag}:{onlyIfNew:true});
    if(!result.modified)throw new HttpError(409,'Otra ventana guardó cambios al mismo tiempo. Actualizá la configuración.');
    return json({...responseData({version,state},environment,env),...extra});
  }finally{await releaseSettingsLock(services.catalog,lock.id);}
}
