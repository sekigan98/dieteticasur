import forge from 'node-forge';
import {XMLParser,XMLValidator} from 'fast-xml-parser';
import {createHash} from 'node:crypto';
import {validCUIT,consumerFinalIdentificationThresholdCents} from '../fiscal.mjs';
import {validDate} from '../inventory.mjs';
import {HttpError} from './security.mjs';
import {arcaHttpsFetch} from './arca-https.mjs';
const ns='http://ar.gov.afip.dif.FEV1/';
const requestTimeoutMs=25000,operationTimeoutMs=45000;
const timeoutCodes=new Set(['ETIMEDOUT','UND_ERR_CONNECT_TIMEOUT','UND_ERR_HEADERS_TIMEOUT','UND_ERR_BODY_TIMEOUT','ABORT_ERR']);
const tlsCodes=new Set(['CERT_HAS_EXPIRED','CERT_NOT_YET_VALID','UNABLE_TO_VERIFY_LEAF_SIGNATURE','UNABLE_TO_GET_ISSUER_CERT_LOCALLY','SELF_SIGNED_CERT_IN_CHAIN','DEPTH_ZERO_SELF_SIGNED_CERT','ERR_TLS_CERT_ALTNAME_INVALID','ERR_SSL_WRONG_VERSION_NUMBER']);
const dnsCodes=new Set(['ENOTFOUND','EAI_AGAIN']);
const networkCodes=new Set(['ECONNRESET','ECONNREFUSED','EHOSTUNREACH','ENETUNREACH','EPIPE','UND_ERR_SOCKET']);
const queryOperations=new Set(['FEParamGetPtosVenta','FECompUltimoAutorizado','FECompConsultar']);
const parser=new XMLParser({ignoreAttributes:true,removeNSPrefix:true,parseTagValue:false,processEntities:true});
const array=value=>value===undefined?[]:Array.isArray(value)?value:[value];
export const xmlEscape=value=>String(value).replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'}[c]));
export function readXML(xml) {
  if(typeof xml!=='string'||xml.length>1500000||/<!DOCTYPE|<!ENTITY/i.test(xml)||XMLValidator.validate(xml)!==true)throw new HttpError(502,'ARCA devolvió una respuesta XML inválida.');
  return parser.parse(xml);
}
export function arcaConfig(env=process.env) {
  const environment=env.ARCA_ENVIRONMENT||'homologation';
  const cuit=String(env.ARCA_CUIT||'').replace(/[-\s]/g,''),pointOfSale=Number(env.ARCA_POINT_OF_SALE),name=String(env.ARCA_LEGAL_NAME||'').trim(),address=String(env.ARCA_ADDRESS||'').trim(),iibb=String(env.ARCA_IIBB||'').trim(),startedOn=String(env.ARCA_STARTED_ON||'');
  const identificationThresholdCents=env.ARCA_CONSUMER_FINAL_LIMIT_PESOS===undefined?consumerFinalIdentificationThresholdCents:Number(env.ARCA_CONSUMER_FINAL_LIMIT_PESOS)*100;
  const missing=[];
  if(!Number.isSafeInteger(identificationThresholdCents)||identificationThresholdCents<100||identificationThresholdCents>10000000000)missing.push('ARCA_CONSUMER_FINAL_LIMIT_PESOS');
  if(!['homologation','production'].includes(environment))missing.push('ARCA_ENVIRONMENT (homologation o production)');
  if(!validCUIT(cuit))missing.push('ARCA_CUIT');
  if(!Number.isInteger(pointOfSale)||pointOfSale<1||pointOfSale>99998)missing.push('ARCA_POINT_OF_SALE');
  for(const [key,value]of [['ARCA_LEGAL_NAME',name],['ARCA_ADDRESS',address],['ARCA_IIBB',iibb],['ARCA_CERT_BASE64',env.ARCA_CERT_BASE64],['ARCA_KEY_BASE64',env.ARCA_KEY_BASE64]])if(!value)missing.push(key);
  if(!validDate(startedOn))missing.push('ARCA_STARTED_ON');
  return {identificationThresholdCents,environment,cuit,pointOfSale,name,address,iibb,startedOn,missing,configured:!missing.length,enabled:env.ARCA_ENABLED==='true',certificate:env.ARCA_CERT_BASE64||'',privateKey:env.ARCA_KEY_BASE64||''};
}
export function publicArcaConfig(config) {
  const names=['identificationThresholdCents','environment','cuit','pointOfSale','name','address','iibb','startedOn','missing','configured','enabled'];return Object.fromEntries(names.map(name=>[name,config[name]]));
}
export function signTicketRequest(config,now=new Date()) {
  try {
    const cert=forge.pki.certificateFromPem(Buffer.from(config.certificate,'base64').toString('utf8')),key=forge.pki.privateKeyFromPem(Buffer.from(config.privateKey,'base64').toString('utf8'));
    if(now<cert.validity.notBefore||now>=cert.validity.notAfter)throw new Error('expired');
    if(cert.publicKey.n.compareTo(key.n)!==0)throw new Error('mismatch');
    const request=`<?xml version="1.0" encoding="UTF-8"?><loginTicketRequest version="1.0"><header><uniqueId>${Math.floor(now.getTime()/1000)}</uniqueId><generationTime>${new Date(now.getTime()-600000).toISOString()}</generationTime><expirationTime>${new Date(now.getTime()+36000000).toISOString()}</expirationTime></header><service>wsfe</service></loginTicketRequest>`;
    const message=forge.pkcs7.createSignedData();message.content=forge.util.createBuffer(request,'utf8');message.addCertificate(cert);message.addSigner({key,certificate:cert,digestAlgorithm:forge.pki.oids.sha256,authenticatedAttributes:[{type:forge.pki.oids.contentType,value:forge.pki.oids.data},{type:forge.pki.oids.messageDigest},{type:forge.pki.oids.signingTime,value:now}]});message.sign();
    return forge.util.encode64(forge.asn1.toDer(message.toAsn1()).getBytes());
  } catch {throw new HttpError(503,'El certificado o la clave de ARCA no son válidos, no coinciden o están vencidos. Revisá la configuración del servidor.');}
}
function communicationError(error,context,status){
  const queue=[error],seen=new Set();let reason='network',transportCode='';
  while(queue.length&&seen.size<20){
    const item=queue.shift();if(!item||typeof item!=='object'||seen.has(item))continue;seen.add(item);
    const code=String(item.code||'');
    if(code==='EPROTO'&&/SSL routines|TLS/.test(String(item.message||''))){reason='tls';transportCode=/dh key too small/.test(String(item.message||''))?'ERR_SSL_DH_KEY_TOO_SMALL':'EPROTO';break;}
    if(item.name==='TimeoutError'||item.name==='AbortError'||timeoutCodes.has(code)){reason='timeout';transportCode=timeoutCodes.has(code)?code:'TIMEOUT';break;}
    if(tlsCodes.has(code)||/^(ERR_SSL_|ERR_TLS_|CERT_|UNABLE_TO_)[A-Z0-9_]+$/.test(code)&&code.length<=100){reason='tls';transportCode=code;break;}
    if(dnsCodes.has(code)){reason='dns';transportCode=code;break;}
    if(networkCodes.has(code)){reason='network';transportCode=code;}
    if(/^(HPE_|UND_ERR_)[A-Z0-9_]+$/.test(code)&&code.length<=100){reason=code.startsWith('HPE_')?'http_protocol':'network';transportCode=code;}
    if(['Z_DATA_ERROR','Z_BUF_ERROR','ARCA_UNSUPPORTED_ENCODING'].includes(code)){reason='encoding';transportCode=code;break;}
    if(code==='ARCA_RESPONSE_TOO_LARGE'){reason='response_size';break;}
    if(code==='ARCA_EMPTY_RESPONSE'){reason='empty_response';break;}
    if(code==='ARCA_INVALID_RESPONSE'){reason='invalid_response';break;}
    if(item.cause)queue.push(item.cause);if(Array.isArray(item.errors))queue.push(...item.errors.slice(0,10));
  }
  if(!transportCode&&reason==='network')transportCode=error?.name==='TypeError'?'TYPE_ERROR':error?.name==='RangeError'?'RANGE_ERROR':'NETWORK_ERROR';
  const details={service:context.service,operation:context.operation,environment:context.environment,transport:context.transport||'fetch',phase:context.phase||'request',reason,...(transportCode?{transportCode}:{}),...(status?{httpStatus:status}:{})};
  const target=context.service==='WSAA'?'la autenticación':context.operation==='FEParamGetPtosVenta'?'la consulta de puntos de venta':context.operation==='FECAESolicitar'?'la emisión':'la consulta de comprobantes';
  const explanation=reason==='timeout'?`se agotó la espera de ${Math.ceil(context.timeoutMs/1000)} segundos`:reason==='tls'?'el servidor no pudo verificar la conexión segura con ARCA':reason==='dns'?'el servidor no pudo resolver la dirección de ARCA':reason==='http_protocol'?'ARCA devolvió una respuesta HTTP incompatible':reason==='encoding'?'no se pudo leer la codificación de la respuesta de ARCA':reason==='response_size'?'ARCA devolvió una respuesta demasiado grande':reason==='empty_response'?'ARCA devolvió una respuesta vacía':reason==='invalid_response'?`ARCA devolvió una respuesta que no se pudo interpretar${status?` (HTTP ${status})`:''}`:'se interrumpió la conexión entre el servidor y ARCA';
  const recovery=context.operation==='FECAESolicitar'?' La emisión queda pendiente: consultá o reintentá la misma venta.':' Podés volver a probar la conexión; esta consulta no emite facturas.';
  return new HttpError(reason==='timeout'?504:502,`No se pudo completar ${target} con ARCA (${context.service} · ${context.environment==='production'?'Producción':'Pruebas'}): ${explanation}${transportCode?` [${transportCode} · ${details.transport} · ${details.phase}]`:''}.${recovery}`,'ARCA_COMMUNICATION',details);
}
async function postSOAP(fetcher,url,action,body,context) {
  let response,text;
  const payload=`<?xml version="1.0" encoding="UTF-8"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body>${body}</soap:Body></soap:Envelope>`;
  try {
    // WSAA requiere SOAPAction presente con valor vacío; WSFE usa la URI de cada operación.
    response=await fetcher(url,{method:'POST',headers:{'Content-Type':'text/xml; charset=utf-8',SOAPAction:action?'"'+ns+action+'"':'""','Content-Length':String(Buffer.byteLength(payload,'utf8')),'Accept-Encoding':'identity','Connection':'close'},body:payload,signal:AbortSignal.timeout(context.timeoutMs)});
    context.phase='headers';
    const bytes=Number(response.headers.get('content-length')||0);if(bytes>1500000)throw Object.assign(new Error(),{code:'ARCA_RESPONSE_TOO_LARGE'});
    context.phase='read_body';
    const reader=response.body?.getReader();if(!reader)throw Object.assign(new Error(),{code:'ARCA_EMPTY_RESPONSE'});const chunks=[];let length=0;
    while(true){const {value,done}=await reader.read();if(done)break;length+=value.length;if(length>1500000){await reader.cancel();throw Object.assign(new Error(),{code:'ARCA_RESPONSE_TOO_LARGE'});}chunks.push(value);}text=Buffer.concat(chunks).toString('utf8');
    if(!text.trim())throw Object.assign(new Error(),{code:'ARCA_EMPTY_RESPONSE'});
  }catch(error){throw communicationError(error,context,response?.status);}
  let result;try{result=readXML(text)?.Envelope?.Body;}catch{throw communicationError({code:'ARCA_INVALID_RESPONSE'},context,response.status);}
  if(result?.Fault)throw new HttpError(502,'ARCA rechazó la comunicación: '+String(result.Fault.faultstring||'Error SOAP').slice(0,240));
  if(!response.ok||!result)throw communicationError({code:'ARCA_INVALID_RESPONSE'},context,response.status);
  return result;
}
const messages=result=>array(result?.Errors?.Err).map(e=>`${e.Code}: ${e.Msg}`).join(' · ').slice(0,700);
function validatePointOfSale(points,config){
  const scalar=value=>String(value??'').trim().replace(/\s+/g,' ').toUpperCase();
  const availablePoints=points.map(point=>({number:Number(point.Nro),emissionType:scalar(point.EmisionTipo),blocked:scalar(point.Bloqueado),deactivatedOn:scalar(point.FchBaja)}));
  const point=availablePoints.find(point=>point.number===config.pointOfSale),environment=config.environment==='production'?'Producción':'Pruebas';
  const label=`El punto ${String(config.pointOfSale).padStart(5,'0')} en ${environment}`;
  // WSFE también identifica los puntos CAE de monotributistas con este rótulo.
  // La coincidencia debe ser exacta: un prefijo CAE incluiría erróneamente CAEA.
  let reason,message;
  if(!point){
    reason='not_listed';
    const listed=availablePoints.filter(p=>Number.isInteger(p.number)&&p.number>0).slice(0,15).map(p=>`${String(p.number).padStart(5,'0')}${p.emissionType?` (${p.emissionType})`:''}`).join(', ');
    message=`${label} no aparece en el listado de ARCA.${listed?` ARCA devolvió: ${listed}.`:' ARCA no devolvió puntos de venta.'} Revisá ese mismo número en Administración de Puntos de Venta y Domicilios → A/B/M de puntos de venta, con sistema Web Services.`;
  }else if(point.blocked==='S'){
    reason='blocked';message=`${label} figura bloqueado en ARCA (Bloqueado: S). Revisalo en Administración de Puntos de Venta y Domicilios → A/B/M de puntos de venta.`;
  }else if(point.blocked!=='N'){
    reason='unknown_status';message=`${label}: ARCA no devolvió un estado de bloqueo reconocible (Bloqueado: ${point.blocked.slice(0,30)||'vacío'}). No se habilitó la emisión.`;
  }else if(!['','NULL','00000000','0000-00-00'].includes(point.deactivatedOn)){
    reason='deactivated';message=`${label} tiene una fecha de baja informada por ARCA (FchBaja: ${point.deactivatedOn.slice(0,30)}). Revisá su estado en A/B/M de puntos de venta.`;
  }else if(point.emissionType&&!['CAE','CAE - MONOTRIBUTO'].includes(point.emissionType)){
    reason='emission_type';message=`${label} tiene tipo de emisión ${point.emissionType.slice(0,30)} según ARCA. Esta integración requiere CAE por Web Services. Verificá el sistema del punto de venta.`;
  }
  if(message)throw new HttpError(400,message,'ARCA_POINT_OF_SALE',{environment:config.environment,pointOfSale:config.pointOfSale,reason,availablePoints:availablePoints.slice(0,30)});
}
export function createArcaClient({config=arcaConfig(),store,fetcher=fetch,wsfeFetcher=fetcher===fetch?arcaHttpsFetch:fetcher,fallbackFetcher=fetcher===fetch?arcaHttpsFetch:null}={}) {
  const prod=config.environment==='production',wsaa=prod?'https://wsaa.afip.gov.ar/ws/services/LoginCms':'https://wsaahomo.afip.gov.ar/ws/services/LoginCms',wsfe=prod?'https://servicios1.afip.gov.ar/wsfev1/service.asmx':'https://wswhomo.afip.gov.ar/wsfev1/service.asmx';
  const cacheKey='ticket/'+createHash('sha256').update(config.environment+config.cuit+config.certificate).digest('hex');let ticketPromise;
  // El cliente se crea por operación del panel. Reserva tiempo para guardar el resultado antes del límite de Netlify.
  let deadline;
  async function post(url,action,body){
    deadline??=Date.now()+operationTimeoutMs;const remaining=deadline-Date.now();
    const primary=action?wsfeFetcher:fetcher;
    const context={service:action?'WSFE':'WSAA',operation:action||'loginCms',environment:config.environment,timeoutMs:Math.max(1,Math.min(requestTimeoutMs,remaining)),transport:primary===arcaHttpsFetch?'https':'fetch',phase:'request'};
    if(remaining<=0)throw communicationError({name:'TimeoutError'},context);
    try{return await postSOAP(primary,url,action,body,context);}
    catch(error){
      // Se repite una sola consulta sin efecto fiscal. La emisión y el login nunca se reenvían automáticamente.
      const retryable=error.code==='ARCA_COMMUNICATION'&&['network','http_protocol','encoding','empty_response'].includes(error.details?.reason);
      if(!fallbackFetcher||!queryOperations.has(action)||!retryable)throw error;
      const left=deadline-Date.now();if(left<=0)throw error;
      return postSOAP(fallbackFetcher,url,action,body,{...context,timeoutMs:Math.min(requestTimeoutMs,left),transport:'https',phase:'request'});
    }
  }
  async function ticket(){
    if(!config.configured)throw new HttpError(503,'Falta completar la configuración de ARCA.');
    const cached=await store.get(cacheKey,{type:'json'});if(cached?.token&&cached?.sign&&Date.parse(cached.expiresAt)>Date.now()+120000)return cached;
    if(ticketPromise)return ticketPromise;
    ticketPromise=(async()=>{const cms=signTicketRequest(config),body=await post(wsaa,null,`<loginCms xmlns="http://wsaa.view.sua.dvadac.desein.afip.gov"><in0>${xmlEscape(cms)}</in0></loginCms>`),xml=body.loginCmsResponse?.loginCmsReturn;if(typeof xml!=='string')throw new HttpError(502,'ARCA no devolvió el ticket de acceso.');const data=readXML(xml)?.loginTicketResponse,ta={token:data?.credentials?.token,sign:data?.credentials?.sign,expiresAt:data?.header?.expirationTime};if(!ta.token||!ta.sign||!(Date.parse(ta.expiresAt)>Date.now()+120000))throw new HttpError(502,'El ticket de acceso de ARCA es inválido.');await store.setJSON(cacheKey,ta);return ta;})();
    try{return await ticketPromise;}finally{ticketPromise=undefined;}
  }
  async function call(method,content='') {
    const ta=await ticket(),auth=`<Auth><Token>${xmlEscape(ta.token)}</Token><Sign>${xmlEscape(ta.sign)}</Sign><Cuit>${config.cuit}</Cuit></Auth>`;
    const body=await post(wsfe,method,`<${method} xmlns="${ns}">${auth}${content}</${method}>`),result=body[method+'Response']?.[method+'Result'];
    if(result===undefined||result===null||typeof result!=='object'&&result!=='')throw new HttpError(502,'Respuesta de ARCA incompleta.');return result;
  }
  async function lastNumber(){const result=await call('FECompUltimoAutorizado',`<PtoVta>${config.pointOfSale}</PtoVta><CbteTipo>11</CbteTipo>`);if(messages(result))throw new HttpError(400,messages(result));if(!/^\d+$/.test(String(result.CbteNro??'')))throw new HttpError(502,'ARCA devolvió una numeración inválida.');const number=Number(result.CbteNro);if(!Number.isSafeInteger(number)||number<0||number>99999999)throw new HttpError(502,'ARCA devolvió una numeración inválida.');return number;}
  return {
    async checkConnection(){
      const result=await call('FEParamGetPtosVenta'),errors=array(result.Errors?.Err),points=array(result.ResultGet?.PtoVenta);
      const noListing=!points.length&&(!errors.length||errors.every(error=>Number(error.Code)===602));
      if(!prod&&noListing){
        await lastNumber();
        return {connected:true,pointOfSale:config.pointOfSale,environment:config.environment,warning:`ARCA no informó el listado de puntos de venta en Pruebas. Se comprobó el acceso consultando la numeración de Factura C del punto ${config.pointOfSale}, sin emitir una factura. Esto solo habilita pruebas y no verifica el punto de venta real.`};
      }
      if(messages(result))throw new HttpError(400,messages(result));
      validatePointOfSale(points,config);
      return {connected:true,pointOfSale:config.pointOfSale,environment:config.environment};
    },
    lastNumber,
    async consult(number){const result=await call('FECompConsultar',`<FeCompConsReq><CbteTipo>11</CbteTipo><CbteNro>${number}</CbteNro><PtoVta>${config.pointOfSale}</PtoVta></FeCompConsReq>`);const errors=array(result.Errors?.Err);if(errors.length&&errors.every(e=>Number(e.Code)===602))return null;if(messages(result))throw new HttpError(400,messages(result));return result.ResultGet||null;},
    async authorize(draft,number){const total=(draft.totalCents/100).toFixed(2),buyer=draft.buyer;
      const detail=`<Concepto>1</Concepto><DocTipo>${buyer.documentType}</DocTipo><DocNro>${buyer.document}</DocNro><CbteDesde>${number}</CbteDesde><CbteHasta>${number}</CbteHasta><CbteFch>${draft.date.replaceAll('-','')}</CbteFch><ImpTotal>${total}</ImpTotal><ImpTotConc>0.00</ImpTotConc><ImpNeto>${total}</ImpNeto><ImpOpEx>0.00</ImpOpEx><ImpTrib>0.00</ImpTrib><ImpIVA>0.00</ImpIVA><MonId>PES</MonId><MonCotiz>1</MonCotiz><CondicionIVAReceptorId>${buyer.vatCondition}</CondicionIVAReceptorId>`;
      const result=await call('FECAESolicitar',`<FeCAEReq><FeCabReq><CantReg>1</CantReg><PtoVta>${config.pointOfSale}</PtoVta><CbteTipo>11</CbteTipo></FeCabReq><FeDetReq><FECAEDetRequest>${detail}</FECAEDetRequest></FeDetReq></FeCAEReq>`),response=array(result.FeDetResp?.FECAEDetResponse)[0];
      if(response?.Resultado==='A'&&/^\d{14}$/.test(response.CAE||''))return {cae:response.CAE,caeExpiresOn:response.CAEFchVto,observations:array(response.Observaciones?.Obs).map(o=>`${o.Code}: ${o.Msg}`)};
      // Ante cualquier rechazo se consulta el mismo número antes de liberar la reserva.
      return {rejected:true,message:messages(result)||array(response?.Observaciones?.Obs).map(o=>`${o.Code}: ${o.Msg}`).join(' · ')||'ARCA no autorizó el comprobante.'};
    }
  };
}
