import {after,before,test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createDatabase} from '../lib/server/db.mjs';
import {handle} from '../lib/server/router.mjs';
import {createStoreWithBusiness} from '../lib/server/business-profile.mjs';
import {defaultServicePreferences} from '../lib/business-model.mjs';
import {bookingDefaults} from '../lib/server/booking-config.mjs';
import {publicInquiryPage} from '../lib/server/public-inquiries.mjs';
import {hash,newSession,sessionCookie} from '../lib/server/security.mjs';
import {finishGoogle} from '../lib/server/google.mjs';
import {localBookingInstant,shiftBookingDay,zonedParts} from '../lib/booking-time.mjs';
import {shiftDate} from '../lib/date-ranges.mjs';
import {today} from '../lib/shop.mjs';

const root='consultas.example.test',origin='https://'+root;
const uuid=()=>randomUUID();
Object.assign(process.env,{
  NODE_ENV:'test',APP_URL:origin,ROOT_DOMAIN:root,DATABASE_SSL:'false',DELTHA_SERVICES_PREVIEW:'true',
  DELTHA_BOOKINGS_PREVIEW:'true',DELTHA_INQUIRIES_PREVIEW:'true',RESEND_API_KEY:'',MAIL_FROM:'',
  GOOGLE_CLIENT_ID:'',GOOGLE_CLIENT_SECRET:'',MP_ACCESS_TOKEN:'',MP_PAYOUT_ENABLED:'false',
});
let db,tech,studio,alpha,beta,staff,seq=1;
const recordTable='deltha_service_cases';
const locks=()=>['deltha_sales','deltha_fiscal_documents','deltha_cash_movements','deltha_service_bookings','deltha_orders','deltha_service_case_quotes'];
const requestOptions=(actor,body)=>({actor,body,method:'POST'});
async function request(path,{actor,body,method='GET',host=root,site=origin}={}){
  const headers={host,'x-forwarded-for':'127.7.'+Math.floor(seq/220)+'.'+seq++%220};
  if(actor?.cookie)headers.cookie=actor.cookie;
  if(body!==undefined)Object.assign(headers,{origin:site,'content-type':'application/json'});
  const response=await handle(new Request('https://'+host+'/api/'+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)}),path.split('?')[0],{db});
  const data=response.headers.get('content-type')?.includes('application/json')?await response.json():null;
  return {status:response.status,data,response};
}
async function call(path,options={},status=200){
  const result=await request(path,options);
  assert.equal(result.status,status,JSON.stringify({path,data:result.data}));
  return result.data;
}
const get=(path,actor,status=200)=>call(path,{actor},status);
const post=(path,actor,body,status=200)=>call(path,requestOptions(actor,body),status);
const put=(path,actor,body,status=200)=>call(path,{actor,body,method:'PUT'},status);
const rows=async(sql,values=[])=>(await db.query(sql,values)).rows;
const count=async(table,store)=>(await rows('SELECT count(*)::int AS n FROM '+table+' WHERE store_id=$1',[store.id]))[0].n;
const changes=async(store,tables=locks())=>Object.fromEntries(await Promise.all(tables.map(async table=>[table,await count(table,store)])));
const detail=(owner,id)=>get('services/case?id='+id,owner);
const mine=(user,id)=>get('inquiries/mine?id='+id,user);
const catalogue=store=>get('public/'+store.slug+'/booking');

async function account(suffix,kind='customer',verified=true){
  const id=uuid(),address=suffix+'@example.test';
  await db.query("INSERT INTO deltha_users(id,name,email,password_hash,verified,onboarding_kind) VALUES($1,'Cuenta ficticia',$2,'fixture',$3,$4)",
    [id,address,verified,kind]);
  const token=await newSession(db,id);
  return {id,address,token,cookie:sessionCookie(token).split(';')[0]};
}
async function store(slug,{meetings=false,team=false}={}){
  const owner=await account('titular-'+slug,'store'),id=uuid();
  await db.transaction(tx=>createStoreWithBusiness(tx,{storeId:id,userId:owner.id,slug,name:'Establecimiento '+slug,
    selection:{operatingType:'services',industry:meetings?'marketing':'pc-repair'}}));
  const keys=['inquiries',...(meetings?['meetings']:[]),...(team?['team']:[])];
  const preferences={...defaultServicePreferences(),enabled:keys,publicModes:meetings?['inquiries','meetings']:['inquiries'],attendance:'both',
    workStyle:team?'team':'solo'};
  await db.query('UPDATE deltha_service_settings SET granted=$1,preferences=$2 WHERE store_id=$3',
    [JSON.stringify(keys),JSON.stringify(preferences),id]);
  return {...owner,id,ownerId:owner.id,slug,preferences};
}
function ficha(overrides={}){
  return {name:'Diagnóstico de computadora',description:'Servicio ficticio de prueba.',active:true,attendance:'inherit',
    modes:['inquiries'],publicModes:['inquiries'],priceKind:'consult',priceCents:null,durationMinutes:null,showPrice:true,
    inquiry:{kinds:['question','estimate'],fields:[{key:'brand',required:true},{key:'model',required:false}],repair:true},...overrides};
}
async function publish(owner){
  const config=await get('services/calendar/settings',owner);
  await put('services/calendar/settings',owner,{revision:config.revision,confirmPublish:true,confirmImpact:true,
    rules:{...bookingDefaults(),published:true,approvalMinutes:180,allowCancel:false,confirmation:'automatic',instructions:'Instrucciones mantenidas en privado.'}});
}
async function form(owner,overrides={}){
  const offer=(await catalogue(owner)).items.find(row=>row.id===owner.item.id);
  return {slug:owner.slug,requestId:uuid(),serviceId:owner.item.id,version:offer.version,kind:'estimate',attendance:'remote',
    subject:'Consulta por equipo',description:'El equipo pierde conexión durante una llamada.',name:'Cliente de prueba',
    phone:'+54 (223) 555 0105',answers:owner.item.inquiry?.fields.length?{brand:'Equipo ficticio',model:'Familia de prueba'}:{},...overrides};
}
async function create(owner,user,overrides={}){
  return post('inquiries/create',user,await form(owner,overrides));
}
const quoteDraft=(caseId,overrides={})=>({caseId,requestId:uuid(),validUntil:shiftDate(today(),7),
  lines:[{description:'Mano de obra',priceCents:2000000,quantity:1},{description:'Repuesto acordado',priceCents:200000,quantity:2}],
  discount:{kind:'fixed',value:10000},observations:'Condiciones y labor acordadas.',...overrides});
const quoteOpinion=(caseId,quote,action='accept',requestId=uuid())=>({caseId,id:quote.id,requestId,action,revision:quote.revision,confirm:true});
const setState=(owner,quote,action,other={},status=200)=>post('commercial/quotes/state',owner,{id:quote.id,revision:quote.revision,action,...other},status);
const caseAction=(actor,record,action,extra={},status=200)=>put('services/case/action',actor,
  {id:record.id,revision:record.revision,requestId:uuid(),action,...extra},status);

before(async()=>{
  const connectionString=process.env.DELTHA_INQUIRIES_TEST_DATABASE;
  if(connectionString){
    const dsn=new URL(connectionString);
    assert.ok(['127.0.0.1','localhost'].includes(dsn.hostname)&&dsn.pathname==='/deltha_inquiries_test'&&dsn.username==='deltha_inquiries');
  }
  db=await createDatabase(connectionString?{connectionString}:{memory:true});
  assert.equal((await rows('SELECT count(*)::int AS n FROM deltha_stores'))[0].n,0);
  tech=await store('tecnica-ensayo');
  studio=await store('agencia-ensayo',{meetings:true,team:true});
  tech.item=(await post('services/catalog',tech,ficha())).item;
  studio.item=(await post('services/catalog',studio,ficha({name:'Proyecto de marketing',modes:['inquiries','meetings'],
    publicModes:['inquiries','meetings'],priceKind:'fixed',priceCents:3000000,showPrice:false,durationMinutes:30,
    inquiry:{kinds:['question','estimate'],fields:[],repair:false}}))).item;
  await publish(tech);await publish(studio);
  alpha=await account('cliente-alpha');beta=await account('cliente-beta');
  staff=await account('caja-agencia','staff');
  await db.query("INSERT INTO deltha_manual_access(store_id,plan_id,expires_at,actor_id,reason) VALUES($1,'impulso',now()+interval '2 days',$2,'Ensayo')",
    [studio.id,studio.ownerId]);
  await db.query("INSERT INTO deltha_members(user_id,store_id,role) VALUES($1,$2,'cashier')",[staff.id,studio.id]);
});
after(async()=>{await db?.close();});

test('public cards allow a technical request without price or calendar and offer remote agency meetings',async()=>{
  const local=(await catalogue(tech)).items[0],agency=(await catalogue(studio)).items[0];
  assert.deepEqual(local.modes,['inquiries']);
  assert.equal(local.durationMinutes,null);assert.equal(local.price,'A consultar');
  assert.equal(agency.price,'A consultar');assert.ok(agency.modes.includes('meetings'));
  assert.deepEqual(agency.attendance,['onsite','remote']);
  assert.deepEqual(local.inquiry.fields.map(field=>field.key),['brand','model']);
  assert.equal(Object.hasOwn(local.inquiry,'repair'),false);
  const page=await publicInquiryPage(db,tech.slug,tech.item.id,'estimate');
  assert.equal(page.offer.id,tech.item.id);assert.equal(page.store.name,'Establecimiento '+tech.slug);
  assert.equal(await publicInquiryPage(db,tech.slug,studio.item.id,'estimate'),null);
  assert.equal(await publicInquiryPage(db,tech.slug,tech.item.id,'invalid'),null);
});

test('the 04B2 switch preserves previous catalogue and existing requests',async()=>{
  const input=await form(tech),first=await post('inquiries/create',alpha,input);
  process.env.DELTHA_INQUIRIES_PREVIEW='false';
  try{
    const catalogueWhilePaused=await catalogue(tech);
    assert.deepEqual(catalogueWhilePaused.items[0].modes,['inquiries']);
    assert.equal(catalogueWhilePaused.items[0].inquiry,undefined);
    assert.equal(await publicInquiryPage(db,tech.slug,tech.item.id,'estimate'),null);
    const repeated=await post('inquiries/create',alpha,input);
    assert.equal(repeated.id,first.id);assert.equal(repeated.reused,true);
    await post('inquiries/create',alpha,{...input,requestId:uuid()},404);
    assert.equal((await mine(alpha,first.id)).record.reference,first.reference);
  }finally{process.env.DELTHA_INQUIRIES_PREVIEW='true';}
});

test('verified session, accepted origin, field schema and safe text are checked on the server',async()=>{
  const actor=await account('sin-verificar','customer',false),body=await form(tech);
  await post('inquiries/create',null,body,401);
  assert.equal((await post('inquiries/create',actor,body,403)).details.code,'INQUIRY_VERIFY');
  await call('inquiries/create',{...requestOptions(alpha,body),site:'https://example.org'},403);
  await call('inquiries/create',{...requestOptions(alpha,body),host:tech.slug+'.'+root},404);
  await post('inquiries/create',alpha,{...body,startsAt:'hora no solicitada'},400);
  await post('inquiries/create',alpha,{...body,attachments:[]},400);
  await post('inquiries/create',alpha,{...body,answers:{}},400);
  await post('inquiries/create',alpha,{...body,description:'PIN: 0000'},400);
  await post('inquiries/create',alpha,{...body,answers:{brand:'Marca',secret:'Dato extra'}},400);
  await post('services/catalog',tech,ficha({inquiry:{kinds:['question'],fields:[{key:'credential',required:true}],repair:false}}),400);
  const expired=await account('sesion-vencida');
  await db.query("UPDATE deltha_sessions SET expires_at=now()-interval '1 minute' WHERE token_hash=$1",[hash(expired.token)]);
  await get('inquiries/mine',expired,401);
});

test('email verification and Google reuse the same customer identity and use an allowlisted return',async()=>{
  const email='cliente-verificacion-consulta@example.test';
  const result=await request('auth/customer/register',requestOptions(null,{destination:'consultas',name:'Persona de ensayo',
    email,password:'clave-ficticia-para-ensayo-648',acceptTerms:true}));
  assert.equal(result.status,201);
  const url=new URL(result.data.devLink);
  assert.equal(url.searchParams.get('destino'),'consultas');
  const verified=await request('auth/verify?'+url.searchParams);
  assert.equal(verified.status,303);
  assert.equal(new URL(verified.response.headers.get('location')).pathname,'/mis-consultas');
  const identified=(await rows('SELECT id,onboarding_kind,verified FROM deltha_users WHERE email=$1',[email]))[0];
  assert.equal(identified.onboarding_kind,'customer');assert.equal(identified.verified,true);
  assert.deepEqual(await rows('SELECT id FROM deltha_stores WHERE owner_id=$1',[identified.id]),[]);
  Object.assign(process.env,{GOOGLE_CLIENT_ID:'fixture-local-google',GOOGLE_CLIENT_SECRET:'fixture-only'});
  try{
    const begin=await request('auth/google/start',requestOptions(null,{destination:'consultas'}));
    assert.equal(begin.status,200);
    const state=new URL(begin.data.url).searchParams;
    const callback=new Request(origin+'/api/auth/google/callback?'+new URLSearchParams({state:state.get('state'),code:'fixture'}),
      {headers:{cookie:begin.response.headers.get('set-cookie').split(';')[0]}});
    const response=await finishGoogle(db,callback,{exchange:async()=>({iss:'accounts.google.com',aud:process.env.GOOGLE_CLIENT_ID,
      sub:'sub-ensayo-04b2',nonce:state.get('nonce'),exp:Math.floor(Date.now()/1000)+120,email:'google-inquiry@example.test',email_verified:true})});
    assert.equal(new URL(response.headers.get('location')).pathname,'/mis-consultas');
    assert.equal((await rows("SELECT onboarding_kind FROM deltha_users WHERE email='google-inquiry@example.test'"))[0].onboarding_kind,'customer');
    await finishGoogle(db,callback,{exchange:()=>assert.fail('El estado OAuth no debe reutilizarse')});
  }finally{process.env.GOOGLE_CLIENT_ID='';process.env.GOOGLE_CLIENT_SECRET='';}
});

test('an undated request is idempotent even after a lost response and creates no transactions',async()=>{
  const user=await account('reintento'),body=await form(tech),before=await changes(tech);
  const [first,second]=await Promise.all([post('inquiries/create',user,body),post('inquiries/create',user,body)]);
  assert.equal(first.id,second.id);assert.match(first.reference,/^CONS-[A-F0-9]{12}$/);
  assert.ok(first.reused!==second.reused);
  await post('inquiries/create',user,{...body,description:'Otra descripción'},409);
  assert.deepEqual(await changes(tech),before);
  assert.equal((await rows('SELECT count(*)::int AS n FROM deltha_service_cases WHERE customer_user_id=$1',[user.id]))[0].n,1);
  const {record}=await mine(user,first.id);
  assert.equal(record.publicPrice,'A consultar');assert.equal(record.repairStage,'received');assert.equal(record.stage,'new');
  assert.equal(record.description,body.description);
});

test('one verified account can follow separate establishments and cannot view a different account',async()=>{
  const a=await create(tech,alpha),b=await create(studio,alpha);
  const contacts=await rows('SELECT store_id,customer_id FROM deltha_booking_customers WHERE user_id=$1',[alpha.id]);
  assert.equal(contacts.length,2);assert.notEqual(contacts[0].customer_id,contacts[1].customer_id);
  assert.equal((await mine(alpha,b.id)).record.id,b.id);
  assert.ok((await get('inquiries/mine',alpha)).records.some(row=>row.id===a.id));
  await get('inquiries/mine?id='+a.id,beta,404);
  await get('services/case?id='+b.id,tech,404);
  await get('services/case?id='+b.id,staff,403);
  await get('services/case?id='+b.id,alpha,403);
  await put('inquiries/reply',beta,{id:a.id,revision:1,action:'reply',requestId:uuid(),message:'Respuesta de otro cliente'},404);
});

test('subscription expiry blocks new inquiries and preserves existing private correspondence',async()=>{
  const shop=await store('consultas-abono-vencido');
  shop.item=(await post('services/catalog',shop,ficha())).item;
  await publish(shop);
  const customer=await account('consulta-durante-vencimiento');
  const body=await form(shop),first=await post('inquiries/create',customer,body);
  await db.query("UPDATE deltha_stores SET created_at=now()-interval '30 days' WHERE id=$1",[shop.id]);
  await get('public/'+shop.slug+'/booking',null,404);
  await post('inquiries/create',customer,{...body,requestId:uuid()},404);
  assert.equal((await post('inquiries/create',customer,body)).id,first.id);
  assert.equal((await mine(customer,first.id)).record.description,body.description);
  assert.equal((await detail(shop,first.id)).record.id,first.id);
  await get('inquiries/mine?id='+first.id,beta,404);
});

test('form revision, publication and channel permissions are revalidated',async()=>{
  const user=await account('formulario-anterior'),body=await form(studio);
  const edited=(await post('services/catalog',studio,{...studio.item,priceCents:3150000,confirmImpact:true})).item;
  studio.item=edited;
  const conflict=await post('inquiries/create',user,body,409);
  assert.equal(conflict.details.code,'INQUIRY_FORM_CHANGED');
  const current=await create(studio,user);
  assert.equal((await mine(user,current.id)).record.publicPrice,'A consultar');
  const off={...studio.preferences,publicModes:['meetings']};
  const info=await get('auth/me',studio),bodyUpdate={revision:info.business.settings.revision,preferences:off};
  const preview=await post('business/services/preview',studio,bodyUpdate);
  await put('business/services',studio,{...bodyUpdate,confirm:true,previewToken:preview.previewToken});
  assert.equal((await catalogue(studio)).items[0].inquiry,undefined);
  await post('inquiries/create',user,{...body,requestId:uuid()},404);
  assert.equal((await mine(user,current.id)).record.id,current.id);
  const snapshot=await get('auth/me',studio),restore={revision:snapshot.business.settings.revision,preferences:studio.preferences};
  const again=await post('business/services/preview',studio,restore);
  await put('business/services',studio,{...restore,confirm:true,previewToken:again.previewToken});
});

test('private notes and friendly messages stay in separate scopes with an idempotent acknowledgement',async()=>{
  const created=await create(studio,beta),owner=studio;
  let current=(await detail(owner,created.id)).record;
  await caseAction(owner,current,'note',{message:'Nota interna de ensayo'});
  current=(await detail(owner,created.id)).record;
  await caseAction(owner,current,'ask',{message:'¿Qué alcance esperás para el proyecto?'});
  current=(await detail(owner,created.id)).record;
  assert.equal(current.stage,'waiting');assert.equal(current.last_reply_by,'business');
  let portal=await mine(beta,created.id);
  assert.ok(portal.events.some(event=>event.message.includes('alcance')));
  assert.ok(!JSON.stringify(portal).includes('Nota interna'));
  await put('services/case',owner,{id:current.id,revision:current.revision,status:'open',note:'No se permite omitir el flujo'},409);
  const input={id:current.id,revision:portal.record.revision,action:'reply',requestId:uuid(),message:'La fecha es flexible.'};
  await put('inquiries/reply',beta,input);
  assert.equal((await put('inquiries/reply',beta,input)).reused,true);
  portal=await mine(beta,created.id);
  assert.equal(portal.events.filter(event=>event.message===input.message).length,1);
  assert.equal(portal.record.stage,'review');
  assert.equal((await detail(owner,created.id)).record.last_reply_by,'customer');
});

test('filters, assignments and archive respect team permissions and preserve the thread',async()=>{
  const user=await account('responsable'),caseId=(await create(studio,user,{subject:'Proyecto distinguible'})).id;
  const {record:person}=await post('services/actors',studio,{kind:'professional',name:'Operador de ensayo',active:true});
  let current=(await detail(studio,caseId)).record;
  await caseAction(studio,current,'assign',{professionalId:person.id});
  current=(await detail(studio,caseId)).record;
  assert.equal(current.assigned_name,person.name);
  const filtered=await get('services/cases?'+new URLSearchParams({status:'active',q:'distinguible',responsible:person.id,from:today(),to:today()}),studio);
  assert.deepEqual(filtered.records.map(row=>row.id),[caseId]);
  await caseAction(studio,current,'close',{confirm:true});
  current=(await detail(studio,caseId)).record;
  await caseAction(studio,current,'archive',{confirm:true});
  assert.equal((await get('services/cases?status=archived',studio)).records[0].id,caseId);
  assert.equal((await mine(user,caseId)).record.archived,true);
  await put('inquiries/reply',user,{id:caseId,revision:current.revision+1,action:'reply',requestId:uuid(),message:'Un mensaje fuera de plazo'},409);
  const other=await create(tech,user);
  const techCase=(await detail(tech,other.id)).record;
  await caseAction(tech,techCase,'assign',{professionalId:person.id},409);
});

test('a linked quote is private until explicitly shared and exposes only its authorized PDF',async()=>{
  const user=await account('quote-private'),created=await create(tech,user),data=quoteDraft(created.id);
  const before=await changes(tech,['deltha_sales','deltha_cash_movements','deltha_fiscal_documents','deltha_orders']);
  const first=await post('commercial/quotes',tech,data);
  assert.equal((await post('commercial/quotes',tech,data)).id,first.id);
  assert.equal(first.data.totalCents,2390000);
  assert.deepEqual((await mine(user,created.id)).quotes,[]);
  await get('inquiries/quote/pdf?caseId='+created.id+'&id='+first.id,user,404);
  const sent=await setState(tech,first,'offer');
  assert.equal((await mine(user,created.id)).quotes[0].version,1);
  await setState(tech,sent,'accept',{},403);
  await get('inquiries/quote/pdf?caseId='+created.id+'&id='+sent.id,beta,404);
  await post('commercial/quotes',studio,quoteDraft(created.id),404);
  const doc=await request('inquiries/quote/pdf?caseId='+created.id+'&id='+sent.id,{actor:user});
  assert.equal(doc.status,200);
  assert.equal(doc.response.headers.get('content-type'),'application/pdf');
  assert.match(doc.response.headers.get('cache-control'),/no-store/);
  assert.equal(Buffer.from(await doc.response.arrayBuffer()).subarray(0,5).toString(),'%PDF-');
  assert.deepEqual(await changes(tech,Object.keys(before)),before);
});

test('resends and quotation decisions are scoped to the verified recipient and queued once per attempt',async()=>{
  const user=await account('quote-resend'),created=await create(tech,user),draft=await post('commercial/quotes',tech,quoteDraft(created.id));
  Object.assign(process.env,{RESEND_API_KEY:'queue-only-fixture',MAIL_FROM:'Deltha <demo@example.test>'});
  try{
    const quote=await setState(tech,draft,'offer');
    const resend={id:quote.id,requestId:uuid()};
    assert.equal((await post('services/case/quote/resend',tech,resend)).mailQueued,true);
    assert.equal((await post('services/case/quote/resend',tech,resend)).reused,true);
    const decision=quoteOpinion(created.id,quote,'reject');
    await post('inquiries/quote/decision',beta,decision,404);
    assert.equal((await post('inquiries/quote/decision',user,decision)).status,'rejected');
    assert.equal((await post('inquiries/quote/decision',user,decision)).reused,true);
    await post('inquiries/quote/decision',user,quoteOpinion(created.id,quote),409);
    const history=await mine(user,created.id);
    assert.equal(history.record.stage,'rejected');
    assert.ok(history.quotes[0].rejectedOn);
    const email=await rows("SELECT recipient,subject,body FROM deltha_mail_outbox WHERE event_key LIKE 'inquiry-%'");
    assert.equal(email.length,3);
    assert.equal(email.filter(row=>row.recipient===user.address).length,2);
    assert.ok(email.every(row=>row.body.includes(history.record.reference)&&!row.body.includes('Mano de obra')));
  }finally{process.env.RESEND_API_KEY='';process.env.MAIL_FROM='';}
});

test('expired offers cannot be accepted or converted',async()=>{
  const user=await account('quote-expired'),created=await create(tech,user);
  const quote=await setState(tech,await post('commercial/quotes',tech,quoteDraft(created.id)),'offer');
  await db.query('UPDATE deltha_quotes SET valid_until=$1 WHERE id=$2',[shiftDate(today(),-1),quote.id]);
  await post('inquiries/quote/decision',user,quoteOpinion(created.id,quote),409);
  assert.equal((await mine(user,created.id)).quotes[0].status,'expired');
  await post('commercial/quotes/convert',tech,{id:quote.id,revision:quote.revision,mode:'paid',payment:'Efectivo'},409);
});

test('concurrent drafts, acceptance and replacement keep a single current immutable version',async()=>{
  const user=await account('quote-version'),created=await create(studio,user);
  const first=await setState(studio,await post('commercial/quotes',studio,quoteDraft(created.id)),'offer');
  const decision=quoteOpinion(created.id,first);
  const replies=await Promise.all([post('inquiries/quote/decision',user,decision),post('inquiries/quote/decision',user,decision)]);
  assert.ok(replies.some(reply=>reply.reused));assert.equal(replies[0].status,'accepted');
  const accepted=(await mine(user,created.id)).quotes[0];
  const requests=await Promise.all([{},{}].map(()=>request('commercial/quotes',requestOptions(studio,quoteDraft(created.id,{discount:{kind:'fixed',value:12345}})))));
  assert.deepEqual(requests.map(r=>r.status).sort(),[200,409]);
  const newer=requests.find(r=>r.status===200).data;
  await setState(studio,newer,'offer',{},409);
  await setState(studio,newer,'offer',{replaceQuoteId:first.id,confirmReplace:true});
  const docs=(await mine(user,created.id)).quotes;
  assert.equal(docs[0].version,2);assert.equal(docs[0].status,'offered');assert.ok(docs[1].retired);
  assert.equal(docs[1].totalCents,accepted.totalCents);assert.equal(docs[1].acceptedOn,accepted.acceptedOn);
  await post('commercial/quotes/convert',studio,{id:first.id,revision:accepted.revision,mode:'paid',payment:'Efectivo'},409);
});

test('repair requires authorization and keeps the equipment and notes private',async()=>{
  const user=await account('reparacion'),created=await create(tech,user);
  let current=(await detail(tech,created.id)).record;
  await caseAction(tech,current,'repair',{status:'repairing'},409);
  await caseAction(tech,current,'repair',{status:'diagnosis',equipment:'Equipo ficticio N.º 10',diagnosis:'Nota de diagnóstico interna'});
  current=(await detail(tech,created.id)).record;
  await caseAction(tech,current,'repair',{status:'approval',equipment:current.data.repair.equipment,diagnosis:current.data.repair.diagnosis});
  current=(await detail(tech,created.id)).record;
  await caseAction(tech,current,'repair',{status:'repairing'},409);
  const quote=await setState(tech,await post('commercial/quotes',tech,quoteDraft(created.id)),'offer');
  await post('inquiries/quote/decision',user,quoteOpinion(created.id,quote));
  current=(await detail(tech,created.id)).record;
  const before=await changes(tech,['deltha_sales','deltha_cash_movements','deltha_fiscal_documents']);
  await caseAction(tech,current,'repair',{status:'repairing',equipment:'Equipo ficticio N.º 10',diagnosis:'Nota de diagnóstico interna'});
  current=(await detail(tech,created.id)).record;
  assert.equal(current.data.agreement.quoteId,quote.id);
  assert.equal(current.stage,'working');
  assert.ok(!JSON.stringify(await mine(user,created.id)).includes('Nota de diagnóstico interna'));
  await caseAction(tech,current,'archive',{confirm:true},409);
  await post('commercial/quotes',tech,quoteDraft(created.id),409);
  assert.deepEqual(await changes(tech,Object.keys(before)),before);
});

test('a meeting proposal uses the 04B calendar and the client actively confirms it',async()=>{
  const user=await account('reunion'),created=await create(studio,user);
  const future=shiftBookingDay(zonedParts(Date.now()).date,4);
  const payload={requestId:uuid(),caseId:created.id,mode:'meetings',attendance:'remote',
    startsAt:localBookingInstant(future+'T13:30'),endsAt:localBookingInstant(future+'T14:00')};
  const pair=await Promise.all([post('services/bookings',studio,payload),post('services/bookings',studio,payload)]);
  const booking=pair[0].booking;
  assert.equal(booking.id,pair[1].booking.id);assert.equal(booking.status,'pending');
  await post('services/bookings',studio,{...payload,requestId:uuid()},409);
  const portal=await mine(user,created.id);
  assert.equal(portal.bookings[0].id,booking.id);
  const decision={id:booking.id,requestId:uuid(),revision:booking.revision,action:'status',status:'confirmed',confirm:true};
  await put('services/calendar/booking',studio,decision,403);
  await put('booking/change',alpha,decision,404);
  assert.equal((await put('booking/change',user,decision)).booking.status,'confirmed');
  assert.equal((await put('booking/change',user,decision)).replay,true);
  assert.ok((await mine(user,created.id)).events.find(event=>event.message.includes('quedó confirmada')));
});

test('a pending proposal can be declined before agreement and frees its resource',async()=>{
  const actor=await account('no-asiste'),created=await create(studio,actor);
  const future=shiftBookingDay(zonedParts(Date.now()).date,5);
  const input={caseId:created.id,requestId:uuid(),mode:'meetings',attendance:'remote',
    startsAt:localBookingInstant(future+'T13:30'),endsAt:localBookingInstant(future+'T14:00')};
  const {booking}=await post('services/bookings',studio,input);
  const response=await put('booking/change',actor,{id:booking.id,revision:booking.revision,requestId:uuid(),action:'status',status:'cancelled',confirm:true});
  assert.equal(response.booking.status,'cancelled');
  const another=await post('services/bookings',studio,{...input,requestId:uuid()});
  assert.notEqual(another.booking.id,booking.id);
});

test('explicit sale conversion reuses the existing transaction, quote and CRM relation',async()=>{
  const actor=await account('convierte'),created=await create(studio,actor),before=await changes(studio,['deltha_sales','deltha_cash_movements','deltha_fiscal_documents']);
  const offer=await setState(studio,await post('commercial/quotes',studio,quoteDraft(created.id)),'offer');
  await post('inquiries/quote/decision',actor,quoteOpinion(created.id,offer));
  assert.deepEqual(await changes(studio,Object.keys(before)),before);
  const approved=(await mine(actor,created.id)).quotes[0];
  const input={id:approved.id,revision:approved.revision,mode:'paid',payment:'Efectivo'};
  const responses=await Promise.all([post('commercial/quotes/convert',studio,input),post('commercial/quotes/convert',studio,input)]);
  assert.equal(responses[0].sale.id,responses[1].sale.id);
  assert.ok(responses.some(result=>result.reused));
  assert.equal(await count('deltha_sales',studio),before.deltha_sales+1);
  assert.equal(await count('deltha_fiscal_documents',studio),before.deltha_fiscal_documents);
  assert.equal((await detail(studio,created.id)).record.sale_id,responses[0].sale.id);
  await post('commercial/quotes',studio,quoteDraft(created.id),409);
});

test('rate limiting is technical and owner export keeps cases isolated',async()=>{
  const actor=await account('limites'),input=await form(tech),created=await post('inquiries/create',actor,input);
  await db.query("INSERT INTO deltha_limits(key,attempts,expires_at) VALUES($1,10,now()+interval '15 minutes') ON CONFLICT(key) DO UPDATE SET attempts=10",
    [hash('inquiry-new:'+actor.id)]);
  await post('inquiries/create',actor,{...input,requestId:uuid()},429);
  const exportData=await get('export',tech);
  assert.equal(exportData.version,7);
  assert.ok(exportData.serviceCases.some(row=>row.id===created.id));
  assert.ok(exportData.serviceCaseQuotes.every(row=>row.store_id===tech.id));
  assert.ok(exportData.serviceCaseEvents.every(row=>row.store_id===tech.id));
});
