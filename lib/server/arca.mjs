import forge from 'node-forge';
import {XMLParser,XMLValidator} from 'fast-xml-parser';
import {createHash} from 'node:crypto';
import {validCUIT,consumerFinalIdentificationThresholdCents} from '../fiscal.mjs';
import {validDate} from '../inventory.mjs';
import {HttpError} from './security.mjs';
const ns='http://ar.gov.afip.dif.FEV1/';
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
async function postSOAP(fetcher,url,action,body) {
  let response,text;
  try {
    // WSAA requiere SOAPAction presente con valor vacío; WSFE usa la URI de cada operación.
    response=await fetcher(url,{method:'POST',headers:{'Content-Type':'text/xml; charset=utf-8',SOAPAction:action?'"'+ns+action+'"':'""'},body:`<?xml version="1.0" encoding="UTF-8"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body>${body}</soap:Body></soap:Envelope>`,signal:AbortSignal.timeout(12000)});
    const bytes=Number(response.headers.get('content-length')||0);if(bytes>1500000)throw new Error('size');
    const reader=response.body?.getReader();if(!reader)throw new Error('empty');const chunks=[];let length=0;
    while(true){const {value,done}=await reader.read();if(done)break;length+=value.length;if(length>1500000){await reader.cancel();throw new Error('size');}chunks.push(value);}text=Buffer.concat(chunks).toString('utf8');
  }catch {throw new HttpError(502,'No se pudo confirmar la respuesta de ARCA. La operación queda pendiente; consultá o reintentá la misma factura.');}
  const result=readXML(text)?.Envelope?.Body;
  if(result?.Fault)throw new HttpError(502,'ARCA rechazó la comunicación: '+String(result.Fault.faultstring||'Error SOAP').slice(0,240));
  if(!response.ok||!result)throw new HttpError(502,'ARCA no está disponible temporalmente. Reintentá la misma factura.');
  return result;
}
const messages=result=>array(result?.Errors?.Err).map(e=>`${e.Code}: ${e.Msg}`).join(' · ').slice(0,700);
export function createArcaClient({config=arcaConfig(),store,fetcher=fetch}={}) {
  const prod=config.environment==='production',wsaa=prod?'https://wsaa.afip.gov.ar/ws/services/LoginCms':'https://wsaahomo.afip.gov.ar/ws/services/LoginCms',wsfe=prod?'https://servicios1.afip.gov.ar/wsfev1/service.asmx':'https://wswhomo.afip.gov.ar/wsfev1/service.asmx';
  const cacheKey='ticket/'+createHash('sha256').update(config.environment+config.cuit+config.certificate).digest('hex');let ticketPromise;
  async function ticket(){
    if(!config.configured)throw new HttpError(503,'Falta completar la configuración de ARCA.');
    const cached=await store.get(cacheKey,{type:'json'});if(cached?.token&&cached?.sign&&Date.parse(cached.expiresAt)>Date.now()+120000)return cached;
    if(ticketPromise)return ticketPromise;
    ticketPromise=(async()=>{const cms=signTicketRequest(config),body=await postSOAP(fetcher,wsaa,null,`<loginCms xmlns="http://wsaa.view.sua.dvadac.desein.afip.gov"><in0>${xmlEscape(cms)}</in0></loginCms>`),xml=body.loginCmsResponse?.loginCmsReturn;if(typeof xml!=='string')throw new HttpError(502,'ARCA no devolvió el ticket de acceso.');const data=readXML(xml)?.loginTicketResponse,ta={token:data?.credentials?.token,sign:data?.credentials?.sign,expiresAt:data?.header?.expirationTime};if(!ta.token||!ta.sign||!(Date.parse(ta.expiresAt)>Date.now()+120000))throw new HttpError(502,'El ticket de acceso de ARCA es inválido.');await store.setJSON(cacheKey,ta);return ta;})();
    try{return await ticketPromise;}finally{ticketPromise=undefined;}
  }
  async function call(method,content='') {
    const ta=await ticket(),auth=`<Auth><Token>${xmlEscape(ta.token)}</Token><Sign>${xmlEscape(ta.sign)}</Sign><Cuit>${config.cuit}</Cuit></Auth>`;
    const body=await postSOAP(fetcher,wsfe,method,`<${method} xmlns="${ns}">${auth}${content}</${method}>`),result=body[method+'Response']?.[method+'Result'];
    if(!result)throw new HttpError(502,'Respuesta de ARCA incompleta.');return result;
  }
  return {
    async checkConnection(){const result=await call('FEParamGetPtosVenta');if(messages(result))throw new HttpError(400,messages(result));const points=array(result.ResultGet?.PtoVenta);if(!points.some(p=>Number(p.Nro)===config.pointOfSale&&p.Bloqueado!=='S'))throw new HttpError(400,'El punto de venta no figura habilitado para Web Services en este ambiente.');return {connected:true,pointOfSale:config.pointOfSale,environment:config.environment};},
    async lastNumber(){const result=await call('FECompUltimoAutorizado',`<PtoVta>${config.pointOfSale}</PtoVta><CbteTipo>11</CbteTipo>`);if(messages(result))throw new HttpError(400,messages(result));const number=Number(result.CbteNro);if(!Number.isSafeInteger(number)||number<0)throw new HttpError(502,'ARCA devolvió una numeración inválida.');return number;},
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
