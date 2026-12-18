import {after,before,test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import forge from 'node-forge';
import {createDatabase} from '../lib/server/db.mjs';
import {createStoreWithBusiness,lockBusiness} from '../lib/server/business-profile.mjs';
import {scopedBookingCustomer} from '../lib/server/booking-customers.mjs';
import {createServiceCase,serviceCaseDetails} from '../lib/server/service-operations.mjs';
import {changeInquiry} from '../lib/server/inquiry-workflow.mjs';
import {handle} from '../lib/server/router.mjs';
import {newSession,sessionCookie} from '../lib/server/security.mjs';
import {saveServiceSupply,serviceSupplyMovement,saveServiceRecipe} from '../lib/server/service-inventory.mjs';
import {closeServiceOperation,previewServiceClosure,serviceClosureContext} from '../lib/server/service-closure.mjs';
import {saveServiceClient,serviceClientDetail,serviceClients,createContactLink,claimServiceContact} from '../lib/server/service-crm.mjs';
import {saveTeamRules,payServiceCommission} from '../lib/server/service-team.mjs';
import {serviceImportPreview,commitServiceImport} from '../lib/server/service-imports.mjs';
import {saveQuote,transitionQuote,convertQuote} from '../lib/server/commercial-quotes.mjs';
import {operationSettings} from '../lib/server/service-operation-access.mjs';
import {dailyServiceReport,occupancyFor,serviceReportExport} from '../lib/server/service-reports.mjs';
import {fiscalPDF} from '../lib/server/fiscal-downloads.mjs';
import {previewInvoice,issueFiscal} from '../lib/server/fiscal-issuance.mjs';
import {recordSale,voidSale} from '../lib/server/commerce.mjs';
import {cashReport,saveCash} from '../lib/server/cash.mjs';
import {seal} from '../lib/server/vault.mjs';
import {shiftDate} from '../lib/date-ranges.mjs';
import {today} from '../lib/shop.mjs';
import {zonedParts} from '../lib/booking-time.mjs';

const origin='https://trabajo.example.test',zone='America/Argentina/Buenos_Aires';
const native=process.env.DELTHA_WORK_TEST_DATABASE;
if(native){
  const url=new URL(native);
  assert.equal(url.hostname,'127.0.0.1');
  assert.equal(url.username,'deltha_work');
  assert.equal(url.pathname,'/deltha_work_test');
  assert.equal(url.search,'');
}
Object.assign(process.env,{NODE_ENV:'test',APP_URL:origin,ROOT_DOMAIN:'trabajo.example.test',DATABASE_SSL:'false',
  DATA_ENCRYPTION_KEY:randomBytes(32).toString('base64url'),DELTHA_SERVICES_PREVIEW:'true',DELTHA_BOOKINGS_PREVIEW:'true',
  DELTHA_INQUIRIES_PREVIEW:'true',DELTHA_SERVICE_OPERATIONS_PREVIEW:'true',DELTHA_FISCAL_ADVANCED_PREVIEW:'true',
  RESEND_API_KEY:'',MAIL_FROM:'',MP_ACCESS_TOKEN:'',MP_PAYOUT_ENABLED:'false'});
const originalFetch=globalThis.fetch;
globalThis.fetch=()=>{throw Error('Esta prueba no permite solicitudes externas.');};
let db,sequence=0;
const row=async(sql,params)=>(await db.query(sql,params)).rows[0];
const count=async(table,store)=>Number((await row('SELECT count(*) AS n FROM '+table+' WHERE store_id=$1',[store.id])).n);
const current=()=>zonedParts(Date.now(),zone).date;
const shoppingProduct=()=>({id:randomUUID(),name:'Repuesto de prueba',description:'',category:'General',active:true,visible:true,
  basis:'unit',baseGrams:100,priceCents:3000,stock:1,vatId:5,costCents:500,lotTracking:false,lots:[],image:''});

async function person(kind='customer',email=kind+'-'+randomUUID()+'@example.test'){
  const id=randomUUID(),user={id,email,name:'Persona ficticia',verified:true};
  await db.query('INSERT INTO deltha_users(id,name,email,password_hash,verified,onboarding_kind) VALUES($1,$2,$3,$4,true,$5)',
    [id,user.name,email,'fixture',kind]);
  return {...user,cookie:sessionCookie(await newSession(db,id)).split(';')[0]};
}
async function shop({team=false,supplies=false,retail=false,type='services'}={}){
  const user=await person('store'),id=randomUUID(),slug='operaciones-'+(++sequence),sid=randomUUID();
  await db.transaction(tx=>createStoreWithBusiness(tx,{storeId:id,userId:user.id,slug,name:'Negocio ficticio '+sequence,
    selection:{operatingType:type,industry:type==='services'?'pc-repair':'general'}}));
  await db.query("INSERT INTO deltha_manual_access(store_id,plan_id,expires_at,reason,actor_id) VALUES($1,'expansion',now()+interval '7 days','Ensayo',$2)",[id,user.id]);
  const enabled=['appointments','meetings','inquiries',...(team?['team']:[]),...(supplies?['supplies']:[]),...(retail?['products']:[])];
  if(type==='services')await db.query('UPDATE deltha_service_settings SET preferences=$2 WHERE store_id=$1',[id,JSON.stringify({
    enabled,publicModes:[],attendance:'both',workStyle:team?'team':'solo',priceVisibility:'by_service',
  })]);
  const terms={id:sid,name:'Atención ficticia',modes:['appointments','meetings','inquiries'],priceKind:'fixed',
    priceCents:10000,durationMinutes:30,attendance:'both',professionalIds:[],prepMinutes:0,cleanupMinutes:0};
  if(type==='services')await db.query('INSERT INTO deltha_service_items(id,store_id,data) VALUES($1,$2,$3)',[sid,id,JSON.stringify(terms)]);
  const product=shoppingProduct();
  if(retail){
    const data=(await row('SELECT data FROM deltha_stores WHERE id=$1',[id])).data;
    await db.query('UPDATE deltha_stores SET data=$2 WHERE id=$1',[id,JSON.stringify({...data,products:[product]})]);
  }
  return {id,user,sid,terms,product};
}
async function customer(store,extra={}){
  const result=await saveServiceClient(db,store.id,store.user,{name:'Contacto ficticio '+randomUUID().slice(0,8),contactOnly:true,...extra});
  return result.customer;
}
async function professional(store){
  const user=await person('staff'),id=randomUUID();
  await db.query("INSERT INTO deltha_members(user_id,store_id,role) VALUES($1,$2,'cashier')",[user.id,store.id]);
  await db.query("INSERT INTO deltha_service_professionals(id,store_id,name,member_id) VALUES($1,$2,'Profesional de prueba',$3)",[id,store.id,user.id]);
  return {id,user};
}
async function appointment(store,{client,pro,status='confirmed',mode='appointments',price='fixed',starts=Date.now()-3600000}={}){
  client??=await customer(store);
  const id=randomUUID(),from=new Date(starts).toISOString(),to=new Date(starts+1800000).toISOString();
  const data={client:{id:client.id,name:client.name,email:'Privado@example.test'},service:{...store.terms,
    priceKind:price,priceCents:price==='fixed'?10000:null},timezone:zone,professional:pro?'Profesional de prueba':null,source:'manual',attendance:'onsite',
    policy:{allowCancel:true,cancellationMinutes:0},instructions:'Dato privado de prueba'};
  return row(`INSERT INTO deltha_service_bookings(id,store_id,request_id,fingerprint,service_id,customer_id,actor_id,
    professional_id,mode,starts_at,ends_at,data,status)
    VALUES($1,$2,$3,'fixture',$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
    [id,store.id,randomUUID(),store.sid,client.id,store.user.id,pro?.id||null,mode,from,to,JSON.stringify(data),status]);
}
async function prepare(store,source,input={}){
  const kind='starts_at' in source?'booking':'case',context=await serviceClosureContext(db,store.id,kind,source.id);
  const body={kind,id:source.id,revision:context.revision,period:context.period,dueOn:shiftDate(current(),2),...input};
  const preview=await previewServiceClosure(db,store.id,body);
  return {summary:preview.summary,body:{...body,token:preview.token,requestId:randomUUID(),confirm:true}};
}
async function api(path,user,method='GET',data){
  const url=origin+'/api/'+path,headers={host:new URL(origin).host,'x-forwarded-for':'127.0.0.2',
    ...(user?{cookie:user.cookie}:{}),...(method==='GET'?{}:{origin,'content-type':'application/json'})};
  const res=await handle(new Request(url,{method,headers,body:data===undefined?undefined:JSON.stringify(data)}),path.split('?')[0],{db});
  return {status:res.status,data:await res.json()};
}
async function supply(store,kind='consumable'){
  const id=randomUUID(),unit=kind==='consumable'?'g':'unit';
  await saveServiceSupply(db,store.id,store.user,{kind,id,unit,revision:0,active:true,lowAt:'50',name:kind==='consumable'?'Mezcla de prueba':'Herramienta de prueba'});
  return id;
}
const movement=(store,id,data)=>serviceSupplyMovement(db,store.id,store.user,{id,requestId:randomUUID(),description:'Operación ficticia',...data});
async function fiscalProfile(store,vatStatus='responsable',environment='homologation'){
  const keys=forge.pki.rsa.generateKeyPair(1024),certificate=forge.pki.createCertificate();
  certificate.publicKey=keys.publicKey;certificate.serialNumber='31';
  certificate.validity.notBefore=new Date(Date.now()-86400000);certificate.validity.notAfter=new Date(Date.now()+86400000);
  certificate.setSubject([{name:'commonName',value:'Ensayo local sin conexión'}]);certificate.setIssuer(certificate.subject.attributes);
  certificate.sign(keys.privateKey,forge.md.sha256.create());
  const profile={name:'Emisor ficticio',pointOfSale:14+sequence,cuit:'20123456786',vatStatus,address:'Domicilio de prueba',iibb:'Exento',
    startedOn:'2021-01-01',configured:true,certificate:Buffer.from(forge.pki.certificateToPem(certificate)).toString('base64'),
    privateKey:Buffer.from(forge.pki.privateKeyToPem(keys.privateKey)).toString('base64')};
  await db.query("INSERT INTO deltha_fiscal_profiles(store_id,environment,cuit,point_of_sale,data,enabled,checked_at) VALUES($1,$5,$2,$3,$4,true,now())",
    [store.id,profile.cuit,profile.pointOfSale,JSON.stringify(seal(profile,'fiscal/'+store.id+'/'+environment)),environment]);
  return profile;
}
before(async()=>{db=await createDatabase(native?{connectionString:native}:{memory:true});});
after(async()=>{if(db)await db.close();globalThis.fetch=originalFetch;});

test('suma consumos, cobro combinado parcial, comisión y CRM en un único cierre reintentable',async()=>{
  const store=await shop({team:true,supplies:true,retail:true}),client=await customer(store),pro=await professional(store);
  const part=await supply(store),tool=await supply(store,'tool'),booking=await appointment(store,{client,pro});
  await movement(store,tool,{kind:'adjustment',quantity:'1',unit:'unit'});
  await movement(store,part,{kind:'purchase',quantity:'1',unit:'kg',costCents:10000,paid:true,method:'Efectivo'});
  await saveServiceRecipe(db,store.id,store.user,{serviceId:store.sid,revision:0,extraCostCents:200,commission:{kind:'fixed',value:730},
    items:[{id:part,quantity:'0,1',unit:'kg'}]});
  await assert.rejects(saveServiceRecipe(db,store.id,store.user,{serviceId:store.sid,revision:1,extraCostCents:0,
    items:[{id:tool,quantity:'1',unit:'unit'}]}),/consumible/i);
  await saveTeamRules(db,store.id,store.user,{id:pro.id,revision:0,ownAgenda:true,commission:{kind:'percent',value:1000}});
  const prior=await api('services/operations/own-agenda?day='+zonedParts(booking.starts_at,zone).date,pro.user);
  assert.equal(prior.status,200);
  assert.equal(prior.data.bookings.find(b=>b.id===booking.id)?.customer,client.name);
  assert.equal(JSON.stringify(prior.data).includes('Privado'),false);
  const body={customerApproved:true,approval:'El cliente aceptó ambos conceptos.',
    products:[{productId:store.product.id,quantity:1}],payments:[{method:'Efectivo',amountCents:3000},{method:'Transferencia',amountCents:2000}]};
  await assert.rejects(prepare(store,booking,{...body,consumption:{[part]:{quantity:'2',unit:'kg'}}}),/insuficientes/i);
  assert.equal(await count('deltha_sales',store),0);
  const prepared=await prepare(store,booking,{...body,consumption:{[part]:{quantity:'125',unit:'g'}}});
  assert.equal(prepared.summary.totalCents,13000);
  assert.equal(prepared.summary.receivedCents,5000);
  assert.equal(prepared.summary.remainingCents,8000);
  assert.equal(prepared.summary.consumption[0].costCents,1250);
  assert.equal(prepared.summary.commission.amountCents,1000);
  assert.equal(prepared.summary.marginCents,null);
  const run=()=>closeServiceOperation(db,store.id,store.user,prepared.body),results=await Promise.all([run(),run()]);
  assert.equal(results.filter(x=>x.reused).length,1);
  const currentResult=results[0].current;
  assert.equal(await count('deltha_sales',store),1);
  assert.equal(await count('deltha_account_receipts',store),2);
  assert.equal(await count('deltha_service_team_commissions',store),1);
  await assert.rejects(closeServiceOperation(db,store.id,store.user,{...prepared.body,requestId:randomUUID()}),/ya se cerró/i);
  assert.equal(Number((await row('SELECT quantity FROM deltha_service_supplies WHERE id=$1',[part])).quantity),875);
  assert.equal(Number((await row('SELECT quantity FROM deltha_service_supplies WHERE id=$1',[tool])).quantity),1);
  assert.equal((await row('SELECT data FROM deltha_stores WHERE id=$1',[store.id])).data.products[0].stock,0);
  await appointment(store,{client,status:'cancelled'});
  await appointment(store,{client,status:'absent'});
  const detail=await serviceClientDetail(db,store.id,client.id);
  assert.equal(detail.client.visits,1);
  assert.equal(detail.client.collectedCents,5000);
  assert.equal(detail.client.outstandingCents,8000);
  assert.equal(detail.client.cancellations,1);
  assert.equal(detail.client.absences,1);
  const req={id:currentResult.id,requestId:randomUUID(),method:'Efectivo',reference:'Recibo interno ficticio',action:'pay',confirm:true};
  await payServiceCommission(db,store.id,store.user,req);
  assert.equal((await payServiceCommission(db,store.id,store.user,req)).reused,true);
  await assert.rejects(voidSale(db,store.id,currentResult.sale.id,store.user.id),/comisión/i);
  await payServiceCommission(db,store.id,store.user,{...req,action:'reverse',requestId:randomUUID()});
  const cash=await cashReport(db,store.id,{date:current()});
  assert.equal(cash.summary.incomeCents,5000);
  assert.equal(cash.expenseCategories.variableCents,10000);
});

test('consulta técnica y reunión gratuita cierran sin venta, stock, caja ni factura',async()=>{
  const store=await shop({supplies:true}),client=await customer(store);
  const part=await supply(store);
  await movement(store,part,{kind:'adjustment',quantity:'5',unit:'g'});
  await saveServiceRecipe(db,store.id,store.user,{serviceId:store.sid,revision:0,extraCostCents:null,items:[{id:part,quantity:'20',unit:'g'}]});
  const {record}=await createServiceCase(db,store.id,store.user,{requestId:randomUUID(),serviceId:store.sid,customerId:client.id,description:'Diagnóstico preliminar'});
  const noPrice=await prepare(store,record,{withoutCharge:true,withoutConsumption:true});
  await closeServiceOperation(db,store.id,store.user,noPrice.body);
  const meeting=await appointment(store,{client,mode:'meetings',price:'free'});
  const noCharge=await prepare(store,meeting,{withoutCharge:true,withoutConsumption:true});
  const result=await closeServiceOperation(db,store.id,store.user,noCharge.body);
  assert.equal(result.current.sale,null);
  assert.equal(await count('deltha_sales',store),0);
  assert.equal(await count('deltha_cash_movements',store),0);
  assert.equal(await count('deltha_fiscal_documents',store),0);
  assert.equal(Number((await row('SELECT quantity FROM deltha_service_supplies WHERE id=$1',[part])).quantity),5);
  await assert.rejects(prepare(store,await appointment(store,{client,status:'cancelled'})),/turno/i);
});

test('protege el último insumo ante cierres simultáneos y preserva la operación ganadora',async()=>{
  const store=await shop({supplies:true}),part=await supply(store);
  await movement(store,part,{kind:'adjustment',quantity:'100',unit:'g'});
  await saveServiceRecipe(db,store.id,store.user,{serviceId:store.sid,revision:0,extraCostCents:null,items:[{id:part,quantity:'100',unit:'g'}]});
  const bookings=await Promise.all([appointment(store),appointment(store)]);
  const ready=await Promise.all(bookings.map(booking=>prepare(store,booking,{payments:[{method:'Efectivo',amountCents:10000}]})));
  const results=await Promise.allSettled(ready.map(operation=>closeServiceOperation(db,store.id,store.user,operation.body)));
  assert.deepEqual(results.map(x=>x.status).sort(),['fulfilled','rejected']);
  assert.match(results.find(x=>x.status==='rejected').reason.message,/insuficientes/i);
  assert.equal(await count('deltha_sales',store),1);
  assert.equal(await count('deltha_service_closures',store),1);
  assert.equal(Number((await row('SELECT quantity FROM deltha_service_supplies WHERE id=$1',[part])).quantity),0);
});

test('CRM verifica identidad, permisos, aislamiento, importación y exportación; conserva comercios no habilitados',async()=>{
  const store=await shop(),other=await shop(),retail=await shop({type:'commerce'}),pro=await professional(store),visitor=await person();
  const client=await customer(store,{email:visitor.email,phone:'2235550101',name:'Nombre de prueba'});
  await assert.rejects(customer(store,{name:'Nombre de prueba'}),error=>error.details?.code==='CONTACT_MATCHES');
  assert.equal((await api('services/operations/client?id='+client.id,other.user)).status,404);
  assert.equal((await api('services/operations/clients',pro.user)).status,403);
  assert.equal((await api('services/operations/clients',retail.user)).status,403);
  process.env.DELTHA_SERVICE_OPERATIONS_PREVIEW='false';
  try{assert.equal((await api('services/operations/clients',store.user)).status,404);}
  finally{process.env.DELTHA_SERVICE_OPERATIONS_PREVIEW='true';}
  const same=await person();
  const link=await createContactLink(db,store.id,store.user,client.id),token=link.path.split('#')[1];
  await assert.rejects(claimServiceContact(db,same,token),/correo/i);
  await claimServiceContact(db,visitor,token);
  await assert.rejects(claimServiceContact(db,visitor,token),/venció/i);
  await db.transaction(async tx=>{
    await lockBusiness(tx,other.id);
    await scopedBookingCustomer(tx,other.id,visitor,{name:'Nexo independiente',phone:'2235550102'});
  });
  assert.equal((await serviceClientDetail(db,store.id,client.id)).client.linked,true);
  assert.equal((await serviceClients(db,other.id,new URLSearchParams({q:'Nexo'}))).clients.length,1);
  const content='nombre,telefono,correo,domicilio,tipo_documento,documento,condicion_iva\nNombre de prueba,2235550103,otra@example.test,,,,\nRepetido,2235550101,repetido@example.test,,,,\nInvalido,4x,mal,,,,';
  const source={kind:'clients',content,format:'csv'};
  const preview=await serviceImportPreview(db,store.id,source);
  assert.deepEqual(preview.report.map(r=>r.status),['review','duplicate','error']);
  const input={...source,confirm:true,confirmPrivacy:true,confirmNames:true,token:preview.token,requestId:randomUUID()};
  await commitServiceImport(db,store.id,store.user,input);
  assert.deepEqual(await commitServiceImport(db,store.id,store.user,input),{imported:1,skipped:2});
  const exported=await serviceReportExport(db,store.id,new URLSearchParams({kind:'clients'}));
  const csv=await exported.text();
  assert.match(csv,/otra@example\.test/);
  assert.doesNotMatch(csv,/Nexo independiente|repetido@example/);
});

test('presupuesto aceptado se convierte una vez y ARCA simulado autoriza prestación mixta sin cobrar',async()=>{
  const store=await shop({retail:true}),client=await customer(store);
  await fiscalProfile(store);
  const {record}=await createServiceCase(db,store.id,store.user,{requestId:randomUUID(),serviceId:store.sid,customerId:client.id,description:'Reparación ficticia'});
  let quote=await saveQuote(db,store.id,store.user,{caseId:record.id,requestId:randomUUID(),customerId:client.id,validUntil:shiftDate(today(),5),
    lines:[{concept:2,description:'Mano de obra',quantity:1,priceCents:12100,vatId:5},{productId:store.product.id,quantity:1}]});
  quote=await transitionQuote(db,store.id,store.user,{id:quote.id,revision:quote.revision,action:'offer'});
  quote=await transitionQuote(db,store.id,store.user,{id:quote.id,revision:quote.revision,action:'accept'});
  await assert.rejects(convertQuote(db,store.id,store.user,{id:quote.id,requestId:randomUUID(),revision:quote.revision,mode:'credit',confirm:true}),/cerr/i);
  const operation=await prepare(store,record);
  const result=await closeServiceOperation(db,store.id,store.user,operation.body);
  const saleId=result.current.sale.id,request={saleId,environment:'homologation'};
  assert.equal(result.current.data.concept,3);
  assert.equal(result.current.data.remainingCents,15100);
  assert.equal((await row('SELECT status FROM deltha_quotes WHERE id=$1',[quote.id])).status,'converted');
  const {document:{draft}}=await previewInvoice(db,store.id,request);
  assert.equal(draft.concept,3);
  assert.equal(draft.totalCents,15100);
  let calls=0;
  const fake=()=>({lastNumber:async()=>0,consult:async()=>null,authorize:async(d,n)=>{
    calls++;assert.equal(n,1);assert.equal(d.concept,3);assert.equal(d.service.to,operation.summary.period.to);
    return {cae:'10000000000001',caeExpiresOn:shiftDate(today(),10).replaceAll('-',''),observations:[]};
  }});
  const first=await issueFiscal(db,store.user,store.id,request,fake);
  const again=await issueFiscal(db,store.user,store.id,request,fake);
  assert.equal(first.id,again.id);
  assert.equal(calls,1);
  assert.equal(await count('deltha_sales',store),1);
  assert.equal(await count('deltha_account_receipts',store),0);
  const report=await dailyServiceReport(db,store.id,await operationSettings(db,store.id));
  assert.equal(report.outstanding,15100);
  assert.deepEqual(report.conversion,{inquiries:1,sales:1});
});

test('un comercio usa su venta habitual y registra gastos fijos sin depender de Servicios',async()=>{
  const store=await shop({type:'commerce'});
  const sale=await recordSale(db,store.id,{requestId:randomUUID(),items:[],amountSale:{amountCents:4400,description:'Venta ficticia'},
    payment:'Efectivo',expectedTotalCents:4400,customer:'Mostrador',notes:''},store.user);
  assert.equal(sale.totalCents,4400);
  await saveCash(db,store.id,store.user,{requestId:randomUUID(),kind:'expense',date:today(),amountCents:1100,description:'Gasto fijo ficticio',payment:'Efectivo',costClass:'fixed'});
  const report=await cashReport(db,store.id);
  assert.equal(report.summary.incomeCents,4400);
  assert.equal(report.expenseCategories.fixedCents,1100);
});

test('ocupación sin jornada configurada se informa como desconocida',()=>{
  assert.equal(occupancyFor('2026-06-15',zone,[],[],[],[]),null);
});

test('una consulta puede tener dos trabajos independientes, con filiación y cuenta de cliente verificadas',async()=>{
  const store=await shop(),other=await shop(),visitor=await person();
  const client=await db.transaction(async tx=>{
    await lockBusiness(tx,store.id);
    return scopedBookingCustomer(tx,store.id,visitor,{name:'Cliente ficticio',phone:'2235550130'});
  });
  const {record:original}=await createServiceCase(db,store.id,store.user,{requestId:randomUUID(),serviceId:store.sid,customerId:client.id,description:'Consulta original'});
  await db.query('UPDATE deltha_service_cases SET customer_user_id=$2 WHERE id=$1',[original.id,visitor.id]);
  const payload={requestId:randomUUID(),serviceId:store.sid,customerId:client.id,parentCaseId:original.id,description:'Trabajo de seguimiento'};
  const {record:first}=await createServiceCase(db,store.id,store.user,payload);
  const {record:second}=await createServiceCase(db,store.id,store.user,{...payload,requestId:randomUUID(),description:'Otro trabajo'});
  assert.equal(first.customer_user_id,visitor.id);
  assert.equal(second.parent_case_id,original.id);
  assert.equal((await createServiceCase(db,store.id,store.user,payload)).record.id,first.id);
  const detail=await serviceCaseDetails(db,store.id,original.id);
  assert.deepEqual(new Set(detail.related.map(item=>item.id)),new Set([first.id,second.id]));
  assert.equal((await serviceCaseDetails(db,store.id,first.id)).related[0].parent,true);
  await assert.rejects(createServiceCase(db,other.id,other.user,{...payload,serviceId:other.sid}),/no encontrada/i);
  assert.equal(await count('deltha_sales',store),0);
});

test('un presupuesto en trabajo admite revisión justificada con aceptación nueva y conserva la versión original',async()=>{
  const store=await shop(),client=await customer(store);
  const {record}=await createServiceCase(db,store.id,store.user,{requestId:randomUUID(),serviceId:store.sid,customerId:client.id,description:'Proyecto acordado'});
  const quoteInput={caseId:record.id,customerId:client.id,validUntil:shiftDate(today(),7),
    lines:[{description:'Servicio de prueba',priceCents:9000,quantity:1,concept:2}]};
  const transition=(quote,action,extra={})=>transitionQuote(db,store.id,store.user,{id:quote.id,revision:quote.revision,action,...extra});
  const first=await transition(await transition(await saveQuote(db,store.id,store.user,{...quoteInput,requestId:randomUUID()}),'offer'),'accept');
  const latest=await serviceCaseDetails(db,store.id,record.id);
  await changeInquiry(db,store.user,{id:record.id,revision:latest.record.revision,requestId:randomUUID(),action:'work',status:'in_progress'},store.id);
  await assert.rejects(saveQuote(db,store.id,store.user,{...quoteInput,requestId:randomUUID()}),/motivo/i);
  const draft=await saveQuote(db,store.id,store.user,{...quoteInput,requestId:randomUUID(),
    amendmentReason:'Cambio solicitado por la persona de prueba.',lines:[{...quoteInput.lines[0],priceCents:12000}]});
  const offered=await transition(draft,'offer',{replaceQuoteId:first.id,confirmReplace:true});
  await assert.rejects(prepare(store,record),/presupuesto/i);
  await assert.rejects(transition(offered,'accept'),/confirmá/i);
  const second=await transition(offered,'accept',{confirmCustomerApproval:true});
  const revised=await serviceCaseDetails(db,store.id,record.id);
  assert.equal(revised.record.data.agreement.quoteId,second.id);
  assert.equal(revised.record.data.agreement.firstQuoteId,first.id);
  const original=await row('SELECT data,status FROM deltha_quotes WHERE id=$1',[first.id]);
  assert.equal(original.data.totalCents,9000);
  assert.equal(original.status,'accepted');
  const prepared=await prepare(store,record);
  assert.equal(prepared.summary.totalCents,12000);
});

test('factura C de servicios recupera una autorización incierta y emite nota de crédito de ensayo sin tocar caja',async()=>{
  const store=await shop(),client=await customer(store);
  await fiscalProfile(store,'monotributo');
  await fiscalProfile(store,'monotributo','production');
  const booked=await appointment(store,{client});
  const operation=await prepare(store,booked,{payments:[{method:'Efectivo',amountCents:10000}]});
  const finished=await closeServiceOperation(db,store.id,store.user,operation.body);
  const saleId=finished.current.sale.id,request={saleId,environment:'homologation'};
  await assert.rejects(issueFiscal(db,store.user,store.id,{...request,environment:'production'},()=>{
    throw Error('El proveedor debe quedar inaccesible en producción para este flujo.');
  }),/Pruebas/i);
  let calls=0;
  const authorized=new Map(),compact=value=>value.replaceAll('-',''),asMoney=value=>value/100;
  const mock=()=>({
    lastNumber:async type=>authorized.get(type)?.CbteDesde||0,
    consult:async (number,type)=>authorized.get(type)?.CbteDesde===number?authorized.get(type):null,
    authorize:async (draft,n)=>{
      calls++;
      const result={cae:'10000000000001',caeExpiresOn:compact(shiftDate(today(),10)),observations:[]};
      if(draft.kind==='invoice'){
        assert.equal(draft.concept,2);
        assert.equal(draft.type,11);
        authorized.set(draft.type,{
          CbteDesde:n,CbteTipo:draft.type,PtoVta:draft.issuer.pointOfSale,DocTipo:draft.buyer.documentType,DocNro:draft.buyer.document,
          CbteFch:compact(draft.date),Concepto:draft.concept,ImpTotal:asMoney(draft.totalCents),ImpNeto:asMoney(draft.netCents),
          ImpIVA:0,ImpOpEx:0,ImpTotConc:0,ImpTrib:0,MonId:'PES',MonCotiz:1,FchServDesde:compact(draft.service.from),
          FchServHasta:compact(draft.service.to),FchVtoPago:compact(draft.service.due),CodAutorizacion:result.cae,FchVto:result.caeExpiresOn,EmisionTipo:'CAE',
        });
        throw Error('Corte simulado después de la autorización.');
      }
      assert.equal(draft.type,13);
      assert.equal(draft.original.type,11);
      return result;
    },
  });
  await assert.rejects(issueFiscal(db,store.user,store.id,request,mock),/Corte simulado/);
  assert.equal((await row('SELECT status FROM deltha_fiscal_documents WHERE store_id=$1',[store.id])).status,'pending');
  const invoice=await issueFiscal(db,store.user,store.id,request,mock);
  assert.equal(invoice.status,'authorized');
  assert.equal(calls,1);
  const pdf=await fiscalPDF(db,store.id,invoice.id);
  assert.match(Buffer.from(await pdf.arrayBuffer()).subarray(0,8).toString(),/^%PDF-/);
  const credit=await issueFiscal(db,store.user,store.id,{...request,kind:'credit',originId:invoice.id,requestId:randomUUID(),
    complete:true,reason:'Ensayo local',eventDate:today()},mock);
  assert.equal(credit.status,'authorized');
  assert.equal(calls,2);
  assert.equal(await count('deltha_sales',store),1);
  assert.equal(await count('deltha_cash_movements',store),0);
  assert.equal((await cashReport(db,store.id)).summary.incomeCents,10000);
});

test('la importación de servicios valida duración y precio y conserva los servicios como privados',async()=>{
  const store=await shop();
  const file={kind:'services',format:'csv',content:[
    'nombre;descripcion;modalidades;tipo_precio;precio;duracion_minutos',
    'Consulta independiente;Diagnóstico a revisar;consulta;consulta;;',
    'Cita sin duración;;turno;fijo;9.500,00;',
    'Consulta independiente;;consulta;gratuito;;',
    'Reunión privada;;reunion;fijo;4500,00;30',
  ].join('\n')};
  const preview=await serviceImportPreview(db,store.id,file);
  assert.deepEqual(preview.report.map(x=>x.status),['ready','error','duplicate','ready']);
  const input={...file,requestId:randomUUID(),confirm:true,confirmPrivacy:true,token:preview.token};
  assert.deepEqual(await commitServiceImport(db,store.id,store.user,input),{imported:2,skipped:2});
  const imported=(await db.query("SELECT data FROM deltha_service_items WHERE store_id=$1 AND data->>'name'<>$2 ORDER BY data->>'name'",
    [store.id,store.terms.name])).rows.map(row=>row.data);
  assert.equal(imported[0].priceCents,null);
  assert.equal(imported[1].priceCents,450000);
  assert.ok(imported.every(row=>row.publicModes.length===0));
  const response=await serviceReportExport(db,store.id,new URLSearchParams({kind:'services'}));
  assert.match(await response.text(),/Reunión privada/);
});
