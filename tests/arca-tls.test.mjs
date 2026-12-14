import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer,request as httpsRequest} from 'node:https';
import {DEFAULT_CIPHERS} from 'node:tls';
import {getDiffieHellman} from 'node:crypto';
import forge from 'node-forge';
import {createArcaHttpsFetch} from '../lib/server/arca-https.mjs';

// Servidor local de prueba: reproduce un DHE de 1024 bits y ofrece ECDHE como alternativa.
// El nivel 1 se aplica solo a este servidor de laboratorio; todos los clientes usan nivel 2.
const keys=forge.pki.rsa.generateKeyPair(2048),certificate=forge.pki.createCertificate();
certificate.publicKey=keys.publicKey;certificate.serialNumber='01';certificate.validity.notBefore=new Date(Date.now()-86400000);certificate.validity.notAfter=new Date(Date.now()+86400000);
certificate.setSubject([{name:'commonName',value:'localhost'}]);certificate.setIssuer(certificate.subject.attributes);certificate.setExtensions([{name:'basicConstraints',cA:true},{name:'subjectAltName',altNames:[{type:2,value:'localhost'}]}]);certificate.sign(keys.privateKey,forge.md.sha256.create());
const cert=forge.pki.certificateToPem(certificate),key=forge.pki.privateKeyToPem(keys.privateKey),group=getDiffieHellman('modp2');
const integer=value=>forge.asn1.create(forge.asn1.Class.UNIVERSAL,forge.asn1.Type.INTEGER,false,(value[0]&128?'\0':'')+value.toString('binary'));
const dhparam=forge.pem.encode({type:'DH PARAMETERS',body:forge.asn1.toDer(forge.asn1.create(forge.asn1.Class.UNIVERSAL,forge.asn1.Type.SEQUENCE,true,[integer(group.getPrime()),integer(group.getGenerator())])).getBytes()});
const endpoint='https://servicios1.afip.gov.ar/wsfev1/service.asmx',body='<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><FEParamGetPtosVenta xmlns="http://ar.gov.afip.dif.FEV1/"><Auth><Token>solo-pruebas</Token></Auth></FEParamGetPtosVenta></soap:Body></soap:Envelope>';
const options={method:'POST',body,headers:{SOAPAction:'"http://ar.gov.afip.dif.FEV1/FEParamGetPtosVenta"'},signal:AbortSignal.timeout(10000)};
async function service(t,weakOnly=false){
 const negotiated=[],sockets=new Set(),server=createServer({key,cert,dhparam,minVersion:'TLSv1.2',maxVersion:'TLSv1.2',honorCipherOrder:true,ciphers:(weakOnly?'DHE-RSA-AES128-GCM-SHA256':'DHE-RSA-AES128-GCM-SHA256:ECDHE-RSA-AES128-GCM-SHA256')+':@SECLEVEL=1'},(req,res)=>{
  negotiated.push(req.socket.getCipher().name);req.resume();req.on('end',()=>{res.setHeader('Content-Type','text/xml');res.end('<respuesta>OK</respuesta>');});
 });
 server.on('tlsClientError',()=>{});server.on('connection',socket=>{sockets.add(socket);socket.once('close',()=>sockets.delete(socket));});
 t.after(async()=>{for(const socket of sockets)socket.destroy();await new Promise(resolve=>server.close(resolve));});
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const port=server.address().port;
 function request(trust=true){return(url,settings,callback)=>httpsRequest({...settings,hostname:'127.0.0.1',port,path:'/wsfev1/service.asmx',servername:'localhost',...(trust?{ca:cert}:{}),ciphers:(settings.ciphers||DEFAULT_CIPHERS)+':@SECLEVEL=2'},callback);}
 return{request,negotiated};
}
test('TLS reproduce DH_KEY_TOO_SMALL y la conexión corregida negocia ECDHE manteniendo nivel 2',async t=>{
 const local=await service(t),request=local.request();
 await assert.rejects(()=>new Promise((resolve,reject)=>{const req=request(endpoint,{method:'POST',agent:false,minVersion:'TLSv1.2',rejectUnauthorized:true,signal:AbortSignal.timeout(10000)},res=>{res.resume();res.on('end',resolve);});req.on('error',reject);req.end(body);}),e=>e.code==='ERR_SSL_DH_KEY_TOO_SMALL'||e.code==='EPROTO'&&/dh key too small/.test(e.message));
 assert.equal(local.negotiated.length,0);
 const response=await createArcaHttpsFetch(request)(endpoint,{...options,signal:AbortSignal.timeout(10000)});
 assert.equal(response.status,200);assert.equal(await response.text(),'<respuesta>OK</respuesta>');assert.deepEqual(local.negotiated,['ECDHE-RSA-AES128-GCM-SHA256']);
});
test('la conexión TLS corregida sigue rechazando un certificado de servidor no confiable',async t=>{
 const local=await service(t);
 await assert.rejects(()=>createArcaHttpsFetch(local.request(false))(endpoint,{...options,signal:AbortSignal.timeout(10000)}),e=>['DEPTH_ZERO_SELF_SIGNED_CERT','SELF_SIGNED_CERT_IN_CHAIN'].includes(e.code));assert.equal(local.negotiated.length,0);
});
test('un servidor que solo ofrece DHE débil sigue rechazado sin bajar la seguridad del cliente',async t=>{
 const local=await service(t,true);
 await assert.rejects(()=>createArcaHttpsFetch(local.request())(endpoint,{...options,signal:AbortSignal.timeout(10000)}));assert.equal(local.negotiated.length,0);
});
