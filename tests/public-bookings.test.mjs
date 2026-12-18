import {after,before,test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createDatabase} from '../lib/server/db.mjs';
import {handle} from '../lib/server/router.mjs';
import {createStoreWithBusiness} from '../lib/server/business-profile.mjs';
import {defaultServicePreferences} from '../lib/business-model.mjs';
import {bookingDefaults} from '../lib/server/booking-config.mjs';
import {hash,newSession,sessionCookie} from '../lib/server/security.mjs';
import {finishGoogle} from '../lib/server/google.mjs';
import {bookingDayBounds,bookingTimeZone,localBookingInstant,shiftBookingDay,zonedParts} from '../lib/booking-time.mjs';

const root='bookings.example.test',origin='https://'+root;
const player={name:'Sol de ensayo',phone:'+54 (223) 555-0001'};
const uuid=()=>randomUUID();
const modes=['appointments','meetings','inquiries'];
Object.assign(process.env,{NODE_ENV:'test',APP_URL:origin,ROOT_DOMAIN:root,DATABASE_SSL:'false',
  DELTHA_SERVICES_PREVIEW:'true',DELTHA_BOOKINGS_PREVIEW:'true',RESEND_API_KEY:'',MAIL_FROM:'',
  MP_ACCESS_TOKEN:'',GOOGLE_CLIENT_ID:'',GOOGLE_CLIENT_SECRET:'',CUSTOM_DOMAINS_ENABLED:'false'});
let db,counter=1,solo,peer,alpha,beta,gamma,cashier,raceBooking,linkBooking,catalogueItem;
const day=(offset,zone=bookingTimeZone)=>shiftBookingDay(zonedParts(Date.now(),zone).date,offset);
const stamp=(offset,hour,zone=bookingTimeZone)=>localBookingInstant(day(offset,zone)+'T'+hour,zone);
const cookieFor=token=>sessionCookie(token).split(';')[0];

async function request(path,{method='GET',actor,body,host=root,site=origin}={}){
  const headers={host,'x-forwarded-for':'127.4.'+Math.floor(counter/240)+'.'+counter++%240};
  if(actor?.cookie)headers.cookie=actor.cookie;
  if(body!==undefined)Object.assign(headers,{'content-type':'application/json',origin:site});
  const req=new Request('https://'+host+'/api/'+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});
  const response=await handle(req,path.split('?')[0],{db});
  const data=response.headers.get('content-type')?.includes('application/json')?await response.json():null;
  return {status:response.status,data,response};
}
async function call(path,options={},status=200){
  const result=await request(path,options);
  assert.equal(result.status,status,JSON.stringify({path,data:result.data}));
  return result.data;
}
const get=(path,actor,status=200)=>call(path,{actor},status);
const post=(path,actor,body,status=200)=>call(path,{actor,body,method:'POST'},status);
const put=(path,actor,body,status=200)=>call(path,{actor,body,method:'PUT'},status);
const rows=async(sql,values=[]) => (await db.query(sql,values)).rows;
const count=async(table,store)=> (await rows('SELECT count(*)::int AS n FROM '+table+' WHERE store_id=$1',[store.id]))[0].n;

async function account(tag,kind='customer',verified=true){
  const id=uuid(),email=tag+'@example.test';
  await db.query("INSERT INTO deltha_users(id,name,email,password_hash,verified,onboarding_kind) VALUES($1,'Cuenta de ensayo',$2,'fixture',$3,$4)",[id,email,verified,kind]);
  const token=await newSession(db,id);
  return {id,email,token,cookie:cookieFor(token)};
}
async function establishment(slug,{team=false,zone=bookingTimeZone}={}){
  const owner=await account('titular-'+slug,'store'),id=uuid();
  await db.transaction(tx=>createStoreWithBusiness(tx,{storeId:id,userId:owner.id,slug,name:'Estudio '+slug,
    selection:{operatingType:'services',industry:'consulting'}}));
  const base={...owner,id,ownerId:owner.id,slug,zone};
  const capabilities=team?[...modes,'team']:modes;
  const preferences={...defaultServicePreferences(),enabled:capabilities,publicModes:modes,attendance:'both',workStyle:team?'team':'solo'};
  await db.query('UPDATE deltha_service_settings SET granted=$1,preferences=$2 WHERE store_id=$3',[JSON.stringify(capabilities),JSON.stringify(preferences),id]);
  for(let weekday=0;weekday<7;weekday++){
    await post('services/availability',base,{weekday,startMinute:540,endMinute:1080,active:true});
  }
  return base;
}
function definition(overrides={}){
  return {name:'Consulta de diagnóstico',description:'Ficha de ensayo',active:true,modes:['appointments'],publicModes:['appointments'],
    attendance:'inherit',priceKind:'fixed',priceCents:1400000,durationMinutes:45,showPrice:true,...overrides};
}
async function item(store,overrides){
  const {item}=await post('services/catalog',store,definition(overrides));
  return item;
}
async function publish(store,overrides={}){
  const config=await get('services/calendar/settings',store);
  return put('services/calendar/settings',store,{revision:config.revision,rules:{...bookingDefaults(),timezone:store.zone,published:true,
    location:'Av. de Ensayo 45',instructions:'Mostrá tu número al ingresar.',policies:'Avisanos si necesitás cambiar tu cita.',
    minNoticeMinutes:15,cancellationMinutes:0,...overrides},confirmPublish:true,confirmImpact:true});
}
async function slots(store,offer,offset,extra={}){
  return get('public/'+store.slug+'/booking/slots?'+new URLSearchParams({serviceId:offer.id,mode:'appointments',
    attendance:'onsite',date:day(offset,store.zone),...extra}));
}
async function holdInput(store,offer,offset,hour,extra={}){
  const choices=await slots(store,offer,offset,extra);
  const startsAt=stamp(offset,hour,store.zone);
  assert.ok(choices.slots.some(slot=>slot.startsAt===startsAt),'Horario esperado '+hour+' para '+store.slug);
  return {slug:store.slug,requestId:uuid(),serviceId:offer.id,mode:'appointments',attendance:'onsite',
    startsAt,version:choices.terms.version,...extra};
}
const confirmInput=(store,hold,extra={})=>({slug:store.slug,holdId:hold.id,...player,requestId:uuid(),acceptPolicies:true,...extra});
const changeInput=(booking,extra={})=>({id:booking.id,revision:booking.revision,requestId:uuid(),confirm:true,...extra});
async function reserve(store,offer,who,offset,hour,extra={}){
  const hold=await post('booking/hold',who,await holdInput(store,offer,offset,hour,extra));
  return (await post('booking/confirm',who,confirmInput(store,hold))).booking;
}
const meeting={mode:'meetings',attendance:'remote'};

before(async()=>{
  const connectionString=process.env.DELTHA_BOOKINGS_TEST_DATABASE;
  if(connectionString){
    const dsn=new URL(connectionString);
    assert.ok(['127.0.0.1','localhost'].includes(dsn.hostname)&&dsn.pathname==='/deltha_bookings_test'&&dsn.username==='deltha_bookings');
  }
  db=await createDatabase(connectionString?{connectionString}:{memory:true});
  assert.equal((await rows('SELECT count(*)::int AS n FROM deltha_stores'))[0].n,0);
  solo=await establishment('estudio-solo');
  peer=await establishment('centro-remoto',{zone:'America/Lima'});
  catalogueItem=await item(solo,{booking:{prepMinutes:15,cleanupMinutes:15}});
  peer.meeting=await item(peer,{name:'Reunión inicial',modes:['meetings'],publicModes:['meetings'],durationMinutes:30,
    priceKind:'free',priceCents:null,attendance:'remote'});
  alpha=await account('cliente-alfa');beta=await account('cliente-beta');gamma=await account('cliente-gamma');
  cashier=await account('caja-demo','staff');
  await db.query("INSERT INTO deltha_members(user_id,store_id,role) VALUES($1,$2,'cashier')",[cashier.id,solo.id]);
  await db.query("INSERT INTO deltha_manual_access(store_id,plan_id,expires_at,actor_id,reason) VALUES($1,'impulso',now()+interval '2 days',$2,'Ensayo')",
    [solo.id,solo.ownerId]);
});
after(async()=>{await db?.close();});

test('public availability needs separate pilot, owner verification and deliberate publication',async()=>{
  await get('public/'+solo.slug+'/booking',null,404);
  const config=await get('services/calendar/settings',solo);
  await put('services/calendar/settings',solo,{revision:config.revision,rules:{...config.rules,published:true}},409);
  await db.query('UPDATE deltha_users SET verified=false WHERE id=$1',[solo.ownerId]);
  await put('services/calendar/settings',solo,{revision:config.revision,rules:{...config.rules,published:true},confirmPublish:true},403);
  await db.query('UPDATE deltha_users SET verified=true WHERE id=$1',[solo.ownerId]);
  await publish(solo);await publish(peer);
  process.env.DELTHA_BOOKINGS_PREVIEW='false';
  try{
    await get('public/'+solo.slug+'/booking',null,404);
    await post('auth/customer/register',null,{name:'Cuenta no habilitada',email:'off@example.test',password:'test-clave-deltha',acceptTerms:true},403);
  }finally{process.env.DELTHA_BOOKINGS_PREVIEW='true';}
  await get('public/'+solo.slug+'/booking');
});

test('published cards keep consultation, explicit free, hidden prices and private fields distinct',async()=>{
  await item(solo,{name:'Presupuesto por encargo',priceKind:'consult',priceCents:null,
    durationMinutes:null,modes:['inquiries'],publicModes:['inquiries']});
  const hidden=await item(solo,{name:'Precio oculto',priceCents:2345678,showPrice:false});
  const data=await get('public/'+solo.slug+'/booking');
  const quote=data.items.find(row=>row.name==='Presupuesto por encargo');
  assert.deepEqual(quote.modes,['inquiries']);
  assert.equal(quote.price,'A consultar');assert.equal(quote.durationMinutes,null);
  assert.equal(data.items.find(row=>row.id===hidden.id).price,'A consultar');
  assert.equal((await get('public/'+peer.slug+'/booking')).items[0].price,'Gratuito');
  assert.equal(data.home,'https://'+solo.slug+'.'+root+'/');
  for(const key of ['id','owner_id','instructions','plan','team'])assert.equal(Object.hasOwn(data,key),false);
  assert.equal(data.items.some(row=>Object.hasOwn(row,'priceCents')),false);
  const q=new URLSearchParams({serviceId:quote.id,mode:'meetings',attendance:'onsite',date:day(3)});
  await get('public/'+solo.slug+'/booking/slots?'+q,null,409);
});

test('tenant hosts and customer/owner routes keep the authorized boundaries',async()=>{
  const host=solo.slug+'.'+root;
  const {response,data}=await request('public/'+solo.slug+'/booking',{host});
  assert.equal(response.status,200);assert.equal(data.slug,solo.slug);
  assert.equal(response.headers.get('cache-control'),'private, no-store');
  await call('public/'+peer.slug+'/booking',{host},404);
  await call('booking/mine',{host,actor:alpha},404);
  await get('services/calendar',alpha,403);
  await get('services/calendar',cashier,403);
  await get('booking/mine',null,401);
  await post('booking/hold',null,{slug:solo.slug},401);
  await call('booking/hold',{actor:alpha,method:'POST',body:{slug:solo.slug},site:'https://different.example.test'},403);
  const expired=await account('sesion-caducada');
  await db.query("UPDATE deltha_sessions SET expires_at=now()-interval '1 second' WHERE token_hash=$1",[hash(expired.token)]);
  assert.equal((await get('booking/identity',expired)).authenticated,false);
  await get('booking/mine',expired,401);
});

test('authorized custom domain requires the active plan and cannot serve a different business',async()=>{
  Object.assign(process.env,{CUSTOM_DOMAINS_ENABLED:'true',CUSTOM_DOMAIN_TARGET:'fixture-test.onrender.com',
    RENDER_SERVICE_ID:'local-test-fixture',RENDER_API_KEY:'synthetic-key-for-local-router-test'});
  const host='agenda.ensayo.example';
  try{
    await db.query('INSERT INTO deltha_domains(id,store_id,hostname,family,token,status,checked_at) VALUES($1,$2,$3,$3,$4,\'active\',now())',
      [uuid(),peer.id,host,'fixture-domain']);
    await call('public/'+peer.slug+'/booking',{host},404);
    const subscription=uuid();
    await db.query("INSERT INTO deltha_subscriptions(id,store_id,reference,plan_id,price_cents,status,request_id) VALUES($1,$2,$3,'expansion',3499900,'authorized',$4)",
      [subscription,peer.id,'fixture-'+peer.id,uuid()]);
    await db.query(`INSERT INTO deltha_billing_payments(id,invoice_id,subscription_id,store_id,plan_id,amount_cents,status,period_start,period_end,approved_at,data)
      VALUES($1,$2,$3,$4,'expansion',3499900,'approved',now()-interval '1 day',now()+interval '29 days',now(),'{"liveMode":true}')`,
      ['booking-test-'+peer.id,'invoice-'+peer.id,subscription,peer.id]);
    assert.equal((await call('public/'+peer.slug+'/booking',{host})).home,'https://'+host+'/');
    await call('public/'+solo.slug+'/booking',{host},404);
    await call('services/calendar',{host,actor:peer},404);
  }finally{
    await db.query('DELETE FROM deltha_billing_payments WHERE store_id=$1',[peer.id]);
    await db.query('DELETE FROM deltha_subscriptions WHERE store_id=$1',[peer.id]);
    process.env.CUSTOM_DOMAINS_ENABLED='false';process.env.RENDER_API_KEY='';
  }
});

test('email signup verifies the shared account without creating merchant membership',async()=>{
  const email='registro-cliente@example.test',password='clave-ficticia-de-ensayo-599';
  const body={name:'Ana de muestra',email,password,acceptTerms:true};
  const result=await request('auth/customer/register',{method:'POST',body});
  assert.equal(result.status,201,JSON.stringify(result.data));
  const actor={cookie:result.response.headers.get('set-cookie').split(';')[0]};
  assert.equal((await get('booking/identity',actor)).verified,false);
  assert.equal((await get('booking/mine',actor,403)).details.code,'BOOKING_VERIFY');
  const url=new URL(result.data.devLink);assert.equal(url.searchParams.get('destino'),'turnos');
  const verification=await request('auth/verify?'+url.searchParams);
  assert.equal(verification.status,303);
  assert.equal(new URL(verification.response.headers.get('location')).pathname,'/mis-turnos');
  assert.equal((await get('booking/identity',actor)).verified,true);
  const row=(await rows('SELECT id,onboarding_kind FROM deltha_users WHERE email=$1',[email]))[0];
  assert.equal(row.onboarding_kind,'customer');
  assert.deepEqual(await rows('SELECT id FROM deltha_stores WHERE owner_id=$1',[row.id]),[]);
  await get('services/calendar',actor,403);
  await post('auth/login',null,{email,password});
  await post('auth/customer/register',null,body,409);
});

test('Google uses the single-use existing state and returns to a customer session via a local mock',async()=>{
  Object.assign(process.env,{GOOGLE_CLIENT_ID:'google-fixture-client',GOOGLE_CLIENT_SECRET:'google-fixture-secret'});
  try{
    const started=await request('auth/google/start',{method:'POST',body:{destination:'turnos'}});
    assert.equal(started.status,200);
    const nonce=new URL(started.data.url).searchParams.get('nonce'),state=new URL(started.data.url).searchParams.get('state');
    const cookie=started.response.headers.get('set-cookie').split(';')[0];
    const callback=new Request(origin+'/api/auth/google/callback?'+new URLSearchParams({state,code:'fixture-code'}),{headers:{cookie}});
    const response=await finishGoogle(db,callback,{exchange:async()=>({iss:'accounts.google.com',aud:process.env.GOOGLE_CLIENT_ID,
      sub:'bookings-subject-id',nonce,exp:Math.floor(Date.now()/1000)+120,email:'google-cliente@example.test',email_verified:true})});
    assert.equal(new URL(response.headers.get('location')).pathname,'/mis-turnos');
    const actor={cookie:response.headers.getSetCookie().find(value=>value.startsWith('deltha-session=')).split(';')[0]};
    assert.equal((await get('booking/identity',actor)).verified,false);
    assert.equal((await rows("SELECT onboarding_kind FROM deltha_users WHERE email='google-cliente@example.test'"))[0].onboarding_kind,'customer');
    await finishGoogle(db,callback,{exchange:()=>assert.fail('Estado usado dos veces')});
  }finally{process.env.GOOGLE_CLIENT_ID='';process.env.GOOGLE_CLIENT_SECRET='';}
});

test('timezone and full service duration control slots, notice and horizon',async()=>{
  assert.equal(localBookingInstant('2026-03-08T02:30','America/New_York'),null);
  assert.equal(localBookingInstant('2026-11-01T01:30','America/New_York'),null);
  assert.equal((bookingDayBounds('2026-11-02','America/New_York')-bookingDayBounds('2026-11-01','America/New_York'))/3600000,25);
  const soloSlots=await slots(solo,catalogueItem,3);
  assert.deepEqual(soloSlots.professionals,[]);
  assert.equal(soloSlots.slots[0].display,'09:15');
  assert.equal(soloSlots.slots.at(-1).display,'17:00');
  assert.equal(soloSlots.slots[0].startsAt.slice(11,16),'12:15');
  const remote=await slots(peer,peer.meeting,3,meeting);
  assert.equal(remote.slots[0].startsAt.slice(11,16),'14:00');
  assert.equal(remote.slots[0].endsAt.slice(11,16),'14:30');
  for(const offset of [-1,46]){
    const query=new URLSearchParams({serviceId:catalogueItem.id,mode:'appointments',attendance:'onsite',date:day(offset)});
    await get('public/'+solo.slug+'/booking/slots?'+query,null,400);
  }
});

test('two independent clients contest the same slot and repeats produce one booking',async()=>{
  const body=await holdInput(solo,catalogueItem,3,'10:00');
  const competing={...body,requestId:uuid()};
  const pair=await Promise.all([
    request('booking/hold',{method:'POST',actor:alpha,body}),
    request('booking/hold',{method:'POST',actor:beta,body:competing}),
  ]);
  assert.deepEqual(pair.map(item=>item.status).sort(),[200,409]);
  const first=pair[0].status===200,winner=first?alpha:beta,other=first?beta:alpha;
  const held=pair[first?0:1].data,original=first?body:competing;
  assert.equal((await post('booking/hold',winner,original)).id,held.id);
  const input=confirmInput(solo,held);
  await post('booking/confirm',other,input,404);
  const records=await Promise.all([post('booking/confirm',winner,input),post('booking/confirm',winner,input)]);
  assert.equal(records[0].booking.id,records[1].booking.id);
  assert.ok(records.some(row=>row.replay===true));
  raceBooking={...records[0].booking,winner,other};
  assert.equal(await count('deltha_service_bookings',solo),1);
  await get('booking/mine?id='+raceBooking.id,other,404);
  assert.equal((await get('booking/mine?id='+raceBooking.id,winner)).booking.status,'confirmed');
  assert.deepEqual((await get('booking/mine',other)).bookings,[]);
  assert.equal((await get('services/calendar?from='+day(3),solo)).bookings.length,1);
  assert.equal((await get('services/calendar?from='+day(3),peer)).bookings.length,0);
  for(const table of ['deltha_sales','deltha_fiscal_documents','deltha_orders'])assert.equal(await count(table,solo),0);
});

test('hold expiry releases the interval and changed prices require explicit review',async()=>{
  const input=await holdInput(solo,catalogueItem,4,'10:00');
  const hold=await post('booking/hold',alpha,input);
  assert.equal((await post('booking/hold',alpha,input)).id,hold.id);
  assert.equal((await slots(solo,catalogueItem,4)).slots.some(x=>x.startsAt===input.startsAt),false);
  await db.query("UPDATE deltha_booking_holds SET expires_at=now()-interval '1 second' WHERE id=$1",[hold.id]);
  assert.equal((await post('booking/confirm',alpha,confirmInput(solo,hold),409)).details.code,'HOLD_EXPIRED');
  const retry=await post('booking/hold',beta,{...input,requestId:uuid()});
  const saved=await post('services/catalog',solo,{...catalogueItem,priceCents:1900000,confirmImpact:true});
  catalogueItem=saved.item;
  const rejected=await post('booking/confirm',beta,confirmInput(solo,retry),409);
  assert.equal(rejected.details.code,'BOOKING_TERMS_CHANGED');
  assert.equal((await get('booking/mine?id='+raceBooking.id,raceBooking.winner)).booking.price,raceBooking.price);
});

test('rescheduling is atomic and keeps accepted price and details until explicit cancellation',async()=>{
  const row=await reserve(solo,catalogueItem,alpha,5,'11:00');
  const other=await reserve(solo,catalogueItem,gamma,5,'13:00');
  const attempt=changeInput(row,{action:'reschedule',startsAt:other.startsAt});
  await put('booking/change',alpha,attempt,409);
  assert.equal((await get('booking/mine?id='+row.id,alpha)).booking.startsAt,row.startsAt);
  const change=changeInput(row,{action:'reschedule',startsAt:stamp(5,'15:00')});
  const moved=(await put('booking/change',alpha,change)).booking;
  assert.equal(moved.startsAt,stamp(5,'15:00'));assert.equal(moved.price,row.price);
  assert.equal((await put('booking/change',alpha,change)).replay,true);
  await put('booking/change',gamma,changeInput(moved,{action:'status',status:'cancelled'}),404);
  const cancel=changeInput(moved,{action:'status',status:'cancelled'});
  assert.equal((await put('booking/change',alpha,cancel)).booking.status,'cancelled');
  assert.equal((await put('booking/change',alpha,cancel)).replay,true);
  assert.ok((await slots(solo,catalogueItem,5)).slots.some(slot=>slot.startsAt===moved.startsAt));
  assert.equal(await count('deltha_booking_events',solo),2);
});

test('one identity can book two businesses without merging scoped customer records',async()=>{
  const samePerson=raceBooking.winner;
  const appointment=await reserve(peer,peer.meeting,samePerson,6,'13:00',meeting);
  const identities=await rows('SELECT store_id,customer_id FROM deltha_booking_customers WHERE user_id=$1',[samePerson.id]);
  assert.equal(identities.length,2);assert.notEqual(identities[0].customer_id,identities[1].customer_id);
  const mine=(await get('booking/mine',samePerson)).bookings;
  assert.ok(mine.some(row=>row.id===appointment.id)&&mine.some(row=>row.id===raceBooking.id));
  await put('services/calendar/booking',solo,changeInput(appointment,{action:'instructions',instructions:'No autorizado'}),404);
  linkBooking=appointment;
});

test('private meeting link and alert outbox apply only to the proper appointment',async()=>{
  const edit=changeInput(linkBooking,{action:'instructions',instructions:'Entrá cinco minutos antes.',invite:'https://video.example.test/cita-privada'});
  Object.assign(process.env,{RESEND_API_KEY:'local-queue-only-fixture',MAIL_FROM:'Deltha <no-reply@example.test>'});
  try{
    await put('services/calendar/booking',peer,{...edit,invite:'http://video.example.test/cita'},400);
    const saved=await put('services/calendar/booking',peer,edit);
    const another=await put('services/calendar/booking',peer,edit);
    assert.equal(another.replay,true);
    const mails=await rows('SELECT subject,body FROM deltha_mail_outbox WHERE event_key LIKE $1',['%'+linkBooking.id+'%']);
    assert.equal(mails.length,2);
    assert.ok(mails.every(mail=>mail.subject.includes('Instrucciones actualizadas')&&!mail.body.includes('video.example.test')));
    const my=(await get('booking/mine?id='+linkBooking.id,raceBooking.winner)).booking;
    assert.equal(my.invite,edit.invite);
    const publicData=JSON.stringify(await get('public/'+peer.slug+'/booking'));
    assert.ok(!publicData.includes('Entrá cinco minutos')&&!publicData.includes('video.example.test'));
    assert.equal((await get('booking/mine?id='+linkBooking.id,raceBooking.other,404)).error,'Cita no encontrada.');
    assert.equal(saved.booking.revision,linkBooking.revision+1);
  }finally{process.env.RESEND_API_KEY='';process.env.MAIL_FROM='';}
});

test('manual walk-in and public holds share locking with no partial contact record',async()=>{
  const postSale=extra=>({requestId:uuid(),serviceId:catalogueItem.id,mode:'appointments',attendance:'onsite',
    startsAt:stamp(7,'10:00'),endsAt:stamp(7,'10:45'),walkIn:{name:'Cliente presencial ficticio',phone:'2235550010'},...extra});
  const potential=await holdInput(solo,catalogueItem,7,'10:00'),manual=postSale({});
  const clientsBefore=await count('deltha_fiscal_customers',solo);
  const [manualResult,holdResult]=await Promise.all([
    request('services/bookings',{method:'POST',actor:solo,body:manual}),
    request('booking/hold',{method:'POST',actor:gamma,body:potential}),
  ]);
  assert.deepEqual([manualResult.status,holdResult.status].sort(),[200,409]);
  assert.equal(await count('deltha_fiscal_customers',solo),clientsBefore+(manualResult.status===200?1:0));
  const walkIn=postSale({startsAt:stamp(7,'13:00'),endsAt:stamp(7,'13:45')});
  const [one,two]=await Promise.all([post('services/bookings',solo,walkIn),post('services/bookings',solo,walkIn)]);
  assert.equal(one.booking.id,two.booking.id);
  assert.equal(one.booking.occupied_from,stamp(7,'12:45'));
  const afterwards=await count('deltha_fiscal_customers',solo);
  assert.equal(afterwards,clientsBefore+(manualResult.status===200?2:1));
  const blocked=await post('services/bookings',solo,postSale({startsAt:stamp(7,'13:45'),endsAt:stamp(7,'14:30')}),409);
  assert.equal(blocked.details.code,'SERVICE_OVERLAP');
  assert.equal(await count('deltha_fiscal_customers',solo),afterwards);
});

test('exceptions respect holidays and special openings and preserve prior future commitments',async()=>{
  const booking=await reserve(solo,catalogueItem,alpha,8,'11:00');
  const holiday={startsAt:stamp(8,'08:00'),endsAt:stamp(8,'19:00'),kind:'closed',reason:'Feriado de prueba',active:true};
  const review=await post('services/calendar/exceptions',solo,holiday,409);
  assert.equal(review.details.code,'BOOKING_IMPACT');
  await post('services/calendar/exceptions',solo,{...holiday,confirmImpact:true});
  assert.deepEqual((await slots(solo,catalogueItem,8)).slots,[]);
  assert.equal((await get('booking/mine?id='+booking.id,alpha)).booking.status,'confirmed');
  const anotherDay=day(9),weekday=zonedParts(stamp(9,'10:00'),solo.zone).weekday;
  const {windows}=await get('services/availability',solo);
  const hours=windows.find(row=>row.weekday===weekday&&!row.professional_id&&!row.resource_id);
  await post('services/availability',solo,{id:hours.id,revision:hours.revision,weekday,startMinute:540,endMinute:1080,active:false,confirmImpact:true});
  assert.deepEqual((await slots(solo,catalogueItem,9)).slots,[]);
  await post('services/calendar/exceptions',solo,{startsAt:anotherDay+'T13:00:00.000Z',endsAt:anotherDay+'T16:00:00.000Z',
    kind:'open',reason:'Horario excepcional de ensayo',active:true});
  assert.equal((await slots(solo,catalogueItem,9)).slots[0].display,'10:15');
});

test('downgrade and subscription expiry preserve the customer’s confirmed appointment',async()=>{
  const shop=await establishment('agenda-abono-vencido');
  const offer=await item(shop);
  await publish(shop);
  const subscription=uuid(),firstPayment=uuid(),secondPayment=uuid();
  await db.query("INSERT INTO deltha_subscriptions(id,store_id,reference,plan_id,price_cents,status,request_id) VALUES($1,$2,$3,'expansion',3499900,'authorized',$4)",
    [subscription,shop.id,'fixture-'+shop.id,uuid()]);
  await db.query(`INSERT INTO deltha_billing_payments(id,invoice_id,subscription_id,store_id,plan_id,amount_cents,status,period_start,period_end,approved_at,data)
    VALUES($1,$2,$3,$4,'expansion',3499900,'approved',now()-interval '1 day',now()+interval '29 days',now(),'{"liveMode":true}')`,
    [firstPayment,uuid(),subscription,shop.id]);
  const appointment=await reserve(shop,offer,alpha,8,'11:00');
  const wanted=await holdInput(shop,offer,9,'11:00');
  await db.query("UPDATE deltha_billing_payments SET period_start=now()-interval '31 days',period_end=now()-interval '1 day' WHERE id=$1",[firstPayment]);
  await db.query("UPDATE deltha_subscriptions SET plan_id='esencial',price_cents=1299900 WHERE id=$1",[subscription]);
  await db.query(`INSERT INTO deltha_billing_payments(id,invoice_id,subscription_id,store_id,plan_id,amount_cents,status,period_start,period_end,approved_at,data)
    VALUES($1,$2,$3,$4,'esencial',1299900,'approved',now()-interval '1 day',now()+interval '29 days',now(),'{"liveMode":true}')`,
    [secondPayment,uuid(),subscription,shop.id]);
  assert.ok((await get('public/'+shop.slug+'/booking')).items.some(item=>item.id===offer.id));
  assert.deepEqual((await get('booking/mine?id='+appointment.id,alpha)).booking.price,appointment.price);
  await db.query("UPDATE deltha_billing_payments SET period_start=period_start-interval '40 days',period_end=period_end-interval '40 days' WHERE subscription_id=$1",[subscription]);
  await db.query("UPDATE deltha_stores SET created_at=now()-interval '30 days' WHERE id=$1",[shop.id]);
  await get('public/'+shop.slug+'/booking',null,404);
  await post('booking/hold',alpha,wanted,404);
  const history=await get('booking/mine?id='+appointment.id,alpha);
  assert.equal(history.booking.status,'confirmed');
  assert.deepEqual(history.booking.price,appointment.price);
  assert.equal((await get('services/calendar/booking?id='+appointment.id,shop)).booking.id,appointment.id);
  await get('booking/mine?id='+appointment.id,beta,404);
});

test('active professional and shared resource capacity both constrain allocation',async()=>{
  const team=await establishment('equipo-salas',{team:true});
  const {record:room}=await post('services/actors',team,{kind:'resource',resourceKind:'room',name:'Sala compartida',active:true,capacity:2});
  const staff=[];
  for(const name of ['Alma','Bea','Cris']){
    const result=await post('services/actors',team,{kind:'professional',name,active:true});
    staff.push(result.record);
  }
  const offer=await item(team,{booking:{resourceId:room.id,professionalIds:staff.map(x=>x.id),prepMinutes:0,cleanupMinutes:15}});
  await publish(team);
  const target=await holdInput(team,offer,10,'10:00');
  const otherInput={...target,requestId:uuid(),professionalId:staff[1].id};
  const [a,b,c]=await Promise.all([
    request('booking/hold',{method:'POST',actor:alpha,body:target}),
    request('booking/hold',{method:'POST',actor:beta,body:otherInput}),
    request('booking/hold',{method:'POST',actor:gamma,body:{...target,requestId:uuid(),professionalId:staff[2].id}}),
  ]);
  const options=[[a,alpha],[b,beta],[c,gamma]];
  assert.deepEqual(options.map(([result])=>result.status).sort(),[200,200,409]);
  const booked=[];
  for(const [result,actor] of options)if(result.status===200)booked.push((await post('booking/confirm',actor,confirmInput(team,result.data))).booking);
  assert.equal(new Set(booked.map(entry=>entry.professional)).size,2);
  assert.ok(booked.every(entry=>['Alma','Bea','Cris'].includes(entry.professional)));
  assert.equal((await slots(team,offer,10)).slots.some(entry=>entry.startsAt===target.startsAt),false);
  const reduced={id:room.id,revision:room.revision,kind:'resource',resourceKind:'room',name:room.name,active:true,capacity:1};
  assert.equal((await post('services/actors',team,reduced,409)).details.code,'SERVICE_DEPENDENCIES');
  await post('services/actors',team,{...reduced,confirmImpact:true});
  const person=staff.find(member=>member.name===booked[0].professional);
  const deactivate={id:person.id,revision:person.revision,kind:'professional',name:person.name,active:false};
  await post('services/actors',team,deactivate,409);
  await post('services/actors',team,{...deactivate,confirmImpact:true});
  assert.ok(!(await slots(team,offer,10)).professionals.some(personNow=>personNow.id===person.id));
  assert.equal((await get('services/calendar?from='+day(10),team)).bookings.length,2);
  const blocked=await post('services/catalog',solo,definition({booking:{professionalIds:[person.id]}}),404);
  assert.match(blocked.error,/profesionales/);
});

test('pending requests wait for approval, expire and cannot be approved twice',async()=>{
  const store=await establishment('agenda-aprobada');
  const offer=await item(store);
  await publish(store,{confirmation:'approval',approvalMinutes:60});
  const row=await reserve(store,offer,alpha,11,'11:00'),other=await reserve(store,offer,beta,11,'13:00');
  assert.equal(row.status,'pending');assert.ok(row.approvalExpiresAt);
  assert.equal(row.instructions,'');
  await put('booking/change',alpha,changeInput(row,{action:'status',status:'confirmed'}),403);
  const body=changeInput(row,{action:'status',status:'confirmed'});
  const [one,two]=await Promise.all([put('services/calendar/booking',store,body),put('services/calendar/booking',store,body)]);
  assert.equal(one.booking.status,'confirmed');assert.equal(two.booking.id,one.booking.id);
  assert.ok(one.replay||two.replay);
  await put('services/calendar/booking',store,changeInput(one.booking,{action:'status',status:'attending'}),409);
  await db.query("UPDATE deltha_service_bookings SET approval_expires_at=now()-interval '1 second' WHERE id=$1",[other.id]);
  assert.equal((await get('booking/mine?id='+other.id,beta)).booking.status,'cancelled');
  await put('services/calendar/booking',store,changeInput(other,{action:'status',status:'confirmed'}),409);
  assert.ok((await slots(store,offer,11)).slots.some(entry=>entry.startsAt===other.startsAt));
});

test('pausing and subscription expiry preserve prior appointments without accepting new ones',async()=>{
  const store=await establishment('agenda-pausa');
  const offer=await item(store);await publish(store);
  const row=await reserve(store,offer,alpha,12,'10:00');
  const hold=await post('booking/hold',beta,await holdInput(store,offer,12,'13:00'));
  const config=await get('services/calendar/settings',store);
  const edit={revision:config.revision,rules:{...config.rules,published:false}};
  assert.equal((await put('services/calendar/settings',store,edit,409)).details.code,'BOOKING_IMPACT');
  await put('services/calendar/settings',store,{...edit,confirmImpact:true});
  await get('public/'+store.slug+'/booking',null,404);
  assert.equal((await post('booking/confirm',beta,confirmInput(store,hold),409)).details.code,'HOLD_EXPIRED');
  await publish(store);
  await db.query("UPDATE deltha_stores SET created_at=now()-interval '45 days' WHERE id=$1",[store.id]);
  await get('public/'+store.slug+'/booking',null,404);
  assert.equal((await get('services/calendar?from='+day(12),store)).bookings[0].id,row.id);
  assert.equal((await get('booking/mine?id='+row.id,alpha)).booking.status,'confirmed');
  const {booking}=await put('services/calendar/booking',store,changeInput(row,{action:'status',status:'cancelled',reason:'Coordinado con el cliente.'}));
  assert.equal(booking.status,'cancelled');
});

test('the owner lane cannot overlap a professional record linked to the same owner',async()=>{
  const store=await establishment('agenda-del-titular',{team:true});
  const offer=await item(store);
  await publish(store);
  const appointment=await reserve(store,offer,alpha,13,'10:00');
  const {record:owner}=await post('services/actors',store,{kind:'professional',name:'Titular de ensayo',active:true,memberId:store.ownerId});
  await post('services/availability',store,{
    weekday:zonedParts(stamp(13,'11:00'),store.zone).weekday,startMinute:540,endMinute:720,professionalId:owner.id,active:true,confirmImpact:true,
  });
  const times=await slots(store,offer,13,{professionalId:owner.id});
  assert.deepEqual(times.professionals.map(person=>person.id),[owner.id]);
  assert.ok(!times.slots.some(slot=>slot.startsAt===appointment.startsAt));
  assert.ok(times.slots.some(slot=>slot.display==='11:00'));
  assert.ok(!times.slots.some(slot=>slot.display==='12:00'));
  await post('services/actors',store,{kind:'professional',id:owner.id,revision:owner.revision,name:owner.name,active:false,memberId:store.ownerId});
  const inactive=await slots(store,offer,13);
  assert.deepEqual(inactive.slots,[]);
  assert.equal((await get('booking/mine?id='+appointment.id,alpha)).booking.status,'confirmed');
});

test('attendance, completion and absence preserve historical dates, money and permissions',async()=>{
  const store=await establishment('agenda-estado');
  const offer=await item(store);await publish(store);
  const attending=await reserve(store,offer,alpha,14,'10:00');
  const absent=await reserve(store,offer,beta,14,'12:00');
  await put('services/calendar/booking',store,changeInput(attending,{action:'status',status:'absent'}),409);
  await db.query(`UPDATE deltha_service_bookings SET
    starts_at=now()-interval '2 hours',ends_at=now()-interval '1 hour',
    occupied_from=now()-interval '2 hours',occupied_until=now()-interval '1 hour'
    WHERE store_id=$1 AND id=ANY($2::uuid[])`,[store.id,[attending.id,absent.id]]);
  const inProgress=(await put('services/calendar/booking',store,changeInput(attending,{action:'status',status:'attending'}))).booking;
  assert.equal(inProgress.status,'attending');
  await put('services/calendar/booking',store,changeInput(attending,{action:'status',status:'completed'}),409);
  const done=(await put('services/calendar/booking',store,changeInput(inProgress,{action:'status',status:'completed'}))).booking;
  assert.equal(done.status,'completed');
  assert.equal(done.starts_at,inProgress.starts_at);
  assert.equal((await put('services/calendar/booking',store,changeInput(absent,{action:'status',status:'absent'}))).booking.status,'absent');
  await put('services/calendar/booking',store,changeInput(done,{action:'status',status:'confirmed'}),409);
  assert.equal((await get('booking/mine?id='+done.id,alpha)).booking.price,attending.price);
  assert.equal(await count('deltha_sales',store),0);
});

test('only explicitly public same-store service images are delivered even without a shop catalogue',async()=>{
  const store=await establishment('agenda-imagenes');
  const pic=uuid(),draftPic=uuid();
  for(const id of [pic,draftPic])await db.query(
    "INSERT INTO deltha_media(id,store_id,content,mime) VALUES($1,$2,$3,'image/png')",[id,store.id,Buffer.from('fixture-image')]);
  const offer=await item(store,{booking:{image:'/api/media/'+pic}});
  await item(store,{name:'Ficha privada',publicModes:[],booking:{image:'/api/media/'+draftPic}});
  await get('media/'+pic,null,404);
  await publish(store);
  const tenant=store.slug+'.'+root;
  const exposed=await request('media/'+pic,{host:tenant});
  assert.equal(exposed.status,200);assert.equal(exposed.response.headers.get('content-type'),'image/png');
  await call('media/'+pic,{host:solo.slug+'.'+root},404);
  await call('media/'+draftPic,{host:tenant},404);
  await post('services/catalog',peer,definition({booking:{image:'/api/media/'+pic}}),404);
  await post('services/catalog',store,{...offer,active:false});
  await call('media/'+pic,{host:tenant},404);
});
