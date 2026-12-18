import {amountCents} from '../payments.mjs';
import {validateBuyer} from '../fiscal.mjs';
import {stableJSON} from '../concurrent-edits.mjs';
import {lockBusiness} from './business-profile.mjs';
import {operationSettings} from './service-operation-access.mjs';
import {requireAccess} from './access.mjs';
import {csvRows,xlsxRows} from './spreadsheet.mjs';
import {saveFiscalCustomer} from './fiscal-customers.mjs';
import {saveServiceItem,serviceModeIds} from './service-catalog.mjs';
import {hash} from './security.mjs';
import {fail,uuid} from './validation.mjs';
import {audit} from './vault.mjs';

const templates={
  clients:['nombre','telefono','correo','domicilio','tipo_documento','documento','condicion_iva'],
  services:['nombre','descripcion','modalidades','tipo_precio','precio','duracion_minutos'],
};
export const serviceImportTemplate=kind=>Object.hasOwn(templates,kind)?templates[kind]:fail('Elegí qué querés importar.');
const fold=value=>String(value??'').trim().normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
const phone=value=>String(value||'').replace(/\D/g,'');
const modeNames={turno:'appointments',reunion:'meetings',consulta:'inquiries'};
const prices={fijo:'fixed',desde:'estimate',consulta:'consult',gratuito:'free'};

function customerData(cell){
  const document=cell.documento||'0',hasDoc=!!cell.documento,documentType=hasDoc?Number(cell.tipo_documento):99;
  const vatCondition=cell.condicion_iva?Number(cell.condicion_iva):5;
  const input={name:cell.nombre,email:(cell.correo||'').toLowerCase(),phone:cell.telefono||'',address:cell.domicilio||'NR',
    document,documentType,vatCondition,contactOnly:!hasDoc};
  if(!input.name||input.name.length>120||input.email&&(!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(input.email)||input.email.length>254)||
    input.phone&&(!/^[+\d ()-]+$/.test(input.phone)||input.phone.length>32))throw Error('Revisá nombre, correo y teléfono.');
  if(hasDoc&&documentType===99||!hasDoc&&(cell.tipo_documento||vatCondition!==5))throw Error('Revisá el documento y la condición de IVA.');
  return {...input,...validateBuyer(input,0,{extended:true})};
}
function serviceData(cell,settings){
  const modesText=fold(cell.modalidades).split('|').map(x=>x.trim());
  const modes=modesText.map(mode=>modeNames[mode]);
  const priceKind=prices[fold(cell.tipo_precio||'consulta')],priceCents=cell.precio?amountCents(cell.precio):null;
  const durationMinutes=cell.duracion_minutos?Number(cell.duracion_minutos):null;
  if(!cell.nombre||cell.nombre.length>100||cell.descripcion?.length>700||!modes.length||modes.some(mode=>!serviceModeIds.includes(mode)||!settings.enabled.includes(mode))||
    new Set(modes).size!==modes.length)throw Error('Ingresá el nombre y una modalidad habilitada. Podés usar turno, reunion o consulta, separadas por |.');
  if(!priceKind||(['fixed','estimate'].includes(priceKind)?!priceCents||priceCents>1e10:cell.precio))
    throw Error('Revisá el tipo y el valor del precio.');
  if(durationMinutes!==null&&(!Number.isInteger(durationMinutes)||durationMinutes<1||durationMinutes>10080)||
    modes.some(mode=>mode==='appointments'||mode==='meetings')&&durationMinutes===null)throw Error('Ingresá una duración entera para turnos o reuniones.');
  return {name:cell.nombre,description:cell.descripcion||'',modes,publicModes:[],attendance:'inherit',
    priceKind,priceCents,durationMinutes,showPrice:true,active:true};
}
function keysFor(client){
  return [...(client.email?['e:'+client.email.toLowerCase()]:[]),...(client.phone?['p:'+phone(client.phone)]:[]),
    ...(client.document&&client.document!=='0'?['d:'+client.documentType+':'+client.document]:[])];
}

export async function serviceImportPreview(db,storeId,input){
  const fields=serviceImportTemplate(input.kind);
  if(typeof input.content!=='string'||input.content.length>2800000||!['csv','xlsx'].includes(input.format))
    fail('Elegí un CSV o Excel .xlsx de hasta 2 MB.');
  const records=input.format==='csv'?csvRows(input.content.replace(/^\uFEFF/,'')):xlsxRows(Buffer.from(input.content,'base64'));
  if(records.length<2||records.length>1001)fail('La planilla admite hasta 1.000 filas por tanda.');
  const headers=records[0].map(fold);
  if(headers.some(key=>!fields.includes(key))||new Set(headers).size!==headers.length||!headers.includes('nombre')||
    input.kind==='services'&&!headers.includes('modalidades'))fail('Usá los encabezados de la plantilla, con una columna por dato.');
  const settings=await operationSettings(db,storeId),found=new Set(),sameNames=new Set();
  if(input.kind==='clients'){
    const {rows}=await db.query(`SELECT lower(data->>'email') AS email,data->>'phone' AS phone,name,document_type AS "documentType",
      document_number AS document FROM deltha_fiscal_customers WHERE store_id=$1`,[storeId]);
    for(const client of rows){for(const key of keysFor(client))found.add(key);sameNames.add(fold(client.name));}
  }else{
    const {rows}=await db.query("SELECT data->>'name' AS name FROM deltha_service_items WHERE store_id=$1",[storeId]);
    for(const row of rows)found.add('s:'+fold(row.name));
  }
  const ready=[],report=[];
  for(let i=1;i<records.length;i++){
    const row=records[i].map(value=>String(value??'').trim());
    const cell=Object.fromEntries(headers.map((header,index)=>[header,row[index]??'']));
    try{
      if(row.slice(headers.length).some(Boolean)||row.some(value=>/[\u0000-\u001F\u007F]/.test(value)))throw Error('Revisá columnas adicionales y caracteres de la fila.');
      const data=input.kind==='clients'?customerData(cell):serviceData(cell,settings);
      const keys=input.kind==='clients'?keysFor(data):['s:'+fold(data.name)];
      if(keys.some(key=>found.has(key))){
        report.push({row:i+1,name:data.name,status:'duplicate',message:'Coincide con una ficha existente o con otra fila. Se deja para revisión.'});continue;
      }
      ready.push(data);
      const nameMatch=input.kind==='clients'&&sameNames.has(fold(data.name));
      report.push({row:i+1,name:data.name,status:nameMatch?'review':'ready',message:nameMatch?'Hay otra ficha con este nombre. Se guarda como contacto independiente si confirmás.':''});
      sameNames.add(fold(data.name));
      for(const key of keys)found.add(key);
    }catch(error){report.push({row:i+1,name:cell.nombre||'',status:'error',message:error.message});}
  }
  return {report,ready,token:hash(stableJSON({storeId,kind:input.kind,format:input.format,file:hash(input.content),report,ready}))};
}

export async function commitServiceImport(db,storeId,user,input){
  if(input.confirm!==true||input.confirmPrivacy!==true||!uuid(input.requestId)||typeof input.token!=='string'||
    typeof input.content!=='string'||input.content.length>2800000)fail('Revisá la vista previa y confirmá el uso de estos datos.');
  const fp=hash(stableJSON({token:input.token,kind:input.kind,format:input.format,file:hash(input.content)}));
  return db.transaction(async tx=>{
    await lockBusiness(tx,storeId);await requireAccess(tx,storeId);await operationSettings(tx,storeId);
    const {rows:[prior]}=await tx.query('SELECT fingerprint,result FROM deltha_service_import_runs WHERE store_id=$1 AND request_id=$2',[storeId,input.requestId]);
    if(prior){
      if(prior.fingerprint!==fp)fail('El archivo cambió. Abrí una importación nueva.',409);
      return prior.result;
    }
    const preview=await serviceImportPreview(tx,storeId,input);
    if(preview.token!==input.token)fail('Las fichas o el archivo cambiaron. Revisá la vista previa otra vez.',409);
    if(!preview.ready.length)fail('La planilla no tiene filas nuevas para guardar.',409);
    if(preview.report.some(row=>row.status==='review')&&input.confirmNames!==true)
      fail('Confirmá que revisaste las coincidencias por nombre.');
    for(const item of preview.ready){
      if(input.kind==='clients')await saveFiscalCustomer(tx,storeId,user,item,{allowContact:true,runInTransaction:tx});
      else await saveServiceItem(tx,storeId,user,item,{runInTransaction:tx});
    }
    const result={imported:preview.ready.length,skipped:preview.report.length-preview.ready.length};
    await tx.query('INSERT INTO deltha_service_import_runs(store_id,request_id,fingerprint,result) VALUES($1,$2,$3,$4)',
      [storeId,input.requestId,fp,JSON.stringify(result)]);
    await audit(tx,user.id,'service.import_'+input.kind,input.requestId,{storeId,...result});
    return result;
  });
}
