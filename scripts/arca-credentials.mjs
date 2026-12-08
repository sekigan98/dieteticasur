// Ejecutar solamente en una computadora de confianza. Nunca sube ni imprime claves.
import forge from 'node-forge';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {validCUIT} from '../lib/fiscal.mjs';
const [action,...args]=process.argv.slice(2),option=name=>args[args.indexOf(name)+1],directory=resolve('.arca-private');
await mkdir(directory,{recursive:true,mode:0o700});
if(action==='csr'){
  const cuit=String(option('--cuit')||'').replace(/[-\s]/g,''),name=String(option('--name')||'').trim();
  if(!validCUIT(cuit)||!name||!args.includes('--cuit')||!args.includes('--name'))throw new Error('Usá: node scripts/arca-credentials.mjs csr --cuit TU_CUIT --name "Razón social"');
  const keys=forge.pki.rsa.generateKeyPair(2048),csr=forge.pki.createCertificationRequest();csr.publicKey=keys.publicKey;csr.setSubject([{name:'countryName',value:'AR'},{name:'organizationName',value:name},{name:'commonName',value:'dietetica-sur'},{name:'serialNumber',value:'CUIT '+cuit}]);csr.sign(keys.privateKey,forge.md.sha256.create());
  const keyPath=join(directory,'arca-private.key'),csrPath=join(directory,'arca-request.csr');
  await writeFile(keyPath,forge.pki.privateKeyToPem(keys.privateKey),{flag:'wx',mode:0o600});await writeFile(csrPath,forge.pki.certificationRequestToPem(csr),{flag:'wx',mode:0o600});
  console.log('Clave privada creada: '+keyPath);console.log('Solicitud para ARCA creada: '+csrPath);console.log('Conservá la clave privada. Entregá únicamente el archivo .csr al trámite de certificados.');
}else if(action==='env'){
  if(!args.includes('--cert')||!args.includes('--key'))throw new Error('Usá: node scripts/arca-credentials.mjs env --cert RUTA_CERTIFICADO --key RUTA_CLAVE');
  const certBytes=await readFile(resolve(option('--cert'))),keyBytes=await readFile(resolve(option('--key'))),cert=forge.pki.certificateFromPem(certBytes.toString()),key=forge.pki.privateKeyFromPem(keyBytes.toString());
  if(cert.publicKey.n.compareTo(key.n)!==0)throw new Error('El certificado y la clave no coinciden.');
  const target=join(directory,'arca-secrets.env');await writeFile(target,`ARCA_CERT_BASE64=${certBytes.toString('base64')}\nARCA_KEY_BASE64=${keyBytes.toString('base64')}\n`,{flag:'wx',mode:0o600});console.log('Variables privadas creadas en: '+target);console.log('Copialas a las variables privadas de Functions. No subas este archivo ni la clave a GitHub.');
}else throw new Error('Acciones disponibles: csr o env. Consultá ARCA_SETUP.md.');
