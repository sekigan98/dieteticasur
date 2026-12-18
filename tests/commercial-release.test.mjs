import {after,before,test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {billingSelection,billingPanelURL,newStoreURL,cyclePrice} from '../lib/billing.mjs';
import {plans} from '../lib/plans.mjs';
import {emptyShop} from '../lib/shop.mjs';
import {access,enforcePlan} from '../lib/server/access.mjs';
import {startSubscription,syncInvoice,cancelSubscription,changePlan} from '../lib/server/billing.mjs';
import {registrationBusiness,servicesSignupPreview} from '../lib/server/business-profile.mjs';
import {createDatabase} from '../lib/server/db.mjs';
import {beginGoogle,finishGoogle} from '../lib/server/google.mjs';
import {publicMedia} from '../lib/server/media-access.mjs';
import {publicStore,handle} from '../lib/server/router.mjs';
import {hash,newSession,sessionCookie} from '../lib/server/security.mjs';

const origin='http://localhost:3000',day=86400000;
Object.assign(process.env,{
 NODE_ENV:'test',APP_URL:origin,ROOT_DOMAIN:'',RESEND_API_KEY:'',MAIL_FROM:'',MP_ACCESS_TOKEN:'',
 MP_MODE:'production',MP_COLLECTOR_ID:'9988',MP_APPLICATION_ID:'7766',CUSTOM_DOMAINS_ENABLED:'false',
});
let db;
const subscriptions=new Map(),invoices=new Map(),payments=new Map();
const providerInfo={collector_id:9988,application_id:7766};
const mp={
 async createSubscription({id,reference,plan,startsAt}){
  const row={...providerInfo,id,external_reference:reference,status:'authorized',
   auto_recurring:{currency_id:'ARS',transaction_amount:plan.priceCents/100,frequency:plan.months,frequency_type:'months',start_date:startsAt},
   init_point:'https://www.mercadopago.com.ar/subscriptions/checkout?preapproval_id='+id};
  subscriptions.set(id,row);return structuredClone(row);
 },
 async getSubscription(id){return structuredClone(subscriptions.get(id));},
 async changeSubscription(id,plan){subscriptions.get(id).auto_recurring.transaction_amount=plan.priceCents/100;return this.getSubscription(id);},
 async cancelSubscription(id){subscriptions.get(id).status='cancelled';return this.getSubscription(id);},
 async getInvoice(id){return structuredClone(invoices.get(id));},
 async getPayment(id){return structuredClone(payments.get(id));},
};

before(async()=>{
 const connectionString=process.env.DELTHA_COMMERCIAL_TEST_DATABASE;
 if(connectionString){
  const uri=new URL(connectionString);
  assert.ok(['127.0.0.1','localhost'].includes(uri.hostname)&&uri.pathname==='/deltha_commercial_test'&&uri.username==='deltha_commercial');
 }
 db=await createDatabase(connectionString?{connectionString}:{memory:true});
 assert.equal((await db.query('SELECT count(*)::int AS n FROM deltha_stores')).rows[0].n,0);
});
after(()=>db.close());

async function storeFixture(slug,{age=365,products=[]}={}){
 const user={id:randomUUID(),email:slug+'@example.test',verified:true},store={id:randomUUID(),slug};
 const data={...emptyShop('Negocio de ensayo'),products,published:true,whatsapp:'5492235550100'};
 await db.query("INSERT INTO deltha_users(id,name,email,password_hash,verified) VALUES($1,'Titular de ensayo',$2,'fixture',true)",[user.id,user.email]);
 await db.query('INSERT INTO deltha_stores(id,owner_id,slug,data,created_at) VALUES($1,$2,$3,$4,$5)',
  [store.id,user.id,slug,JSON.stringify(data),new Date(Date.now()-age*day).toISOString()]);
 return {user,store,data};
}
async function subscription(auth,{legacy=false,cycle='monthly',planId='impulso',quotedPriceCents,extras={}}={}){
 const result=await startSubscription(db,auth,{planId,billingCycle:cycle,requestId:randomUUID(),quotedPriceCents,...extras},mp);
 if(legacy)await db.query("UPDATE deltha_subscriptions SET data=data-'impulsoPublicProducts' WHERE id=$1",[result.id]);
 return (await db.query('SELECT * FROM deltha_subscriptions WHERE id=$1',[result.id])).rows[0];
}
async function approve(row,when=Date.now()-7200000,amountCents=Number(row.price_cents)){
 const at=new Date(when).toISOString(),id=randomUUID();
 invoices.set(id,{id,preapproval_id:row.provider_id,payment:{id},debit_date:at,transaction_amount:amountCents/100});
 payments.set(id,{...providerInfo,id,live_mode:true,currency_id:'ARS',transaction_amount:amountCents/100,status:'approved',
  date_approved:at,date_created:at,date_last_updated:at});
 await syncInvoice(db,id,mp);
 return id;
}
async function api(path,auth,body){
 const cookie=auth?sessionCookie(await newSession(db,auth.user.id)).split(';')[0]:'';
 const request=new Request(origin+'/api/'+path,{method:body?'POST':'GET',headers:{cookie,origin,'content-type':'application/json'},
  body:body?JSON.stringify(body):undefined});
 return handle(request,path,{db});
}

test('the sales offer preserves prices and plan rights and links to the selected billing frequency',()=>{
 assert.deepEqual(plans.map(({priceCents,products,publicProducts,sessions,imageMB,themes,customDomain})=>
  [priceCents,products,publicProducts,sessions,imageMB,themes.length,customDomain]),[
  [1299900,300,50,1,25,1,false],[1999900,1000,500,2,100,3,false],[3499900,5000,3000,3,300,6,true],
 ]);
 assert.deepEqual(plans.map(plan=>cyclePrice(plan,'annual')),[10919160,16799160,29399160]);
 const annual=billingSelection('impulso','annual');
 assert.equal(billingPanelURL(annual),'/panel?plan=impulso&ciclo=anual&seccion=billing');
 assert.equal(newStoreURL(annual),billingPanelURL(annual));
 assert.equal(newStoreURL(billingSelection('esencial','monthly')),'/panel');
 assert.equal(billingSelection(['impulso'],'annual'),null);
});

test('an existing Impulso authorization retains 300 after a renewal and the billing API reflects its terms',async()=>{
 const auth=await storeFixture('impulso-anterior');
 const row=await subscription(auth,{legacy:true,quotedPriceCents:1999900});
 await approve(row,Date.now()-45*day);
 assert.equal((await access(db,auth.store.id)).plan.publicProducts,300);
 const renewal=await approve(row);
 await syncInvoice(db,renewal,mp);
 const res=await api('billing',auth);
 assert.equal(res.status,200);
 const {access:entitlement,plans:offers,subscription:mandate,payments:history}=await res.json();
 assert.equal(entitlement.state,'active');
 assert.equal(entitlement.plan.publicProducts,300);
 assert.equal(offers.find(plan=>plan.id==='impulso').publicProducts,300);
 assert.equal(Number(mandate.price_cents),1999900);
 assert.equal(history.length,2);
});

test('new monthly and yearly Impulso mandates use their server quote and gain 500 only after approval',async()=>{
 for(const [cycle,quotedPriceCents] of [['monthly',1999900],['annual',16799160]]){
  const auth=await storeFixture('impulso-'+cycle,{age:0});
  const row=await subscription(auth,{cycle,quotedPriceCents,extras:{impulsoPublicProducts:5000}});
  assert.equal(row.data.impulsoPublicProducts,500);
  assert.equal(Number(row.price_cents),quotedPriceCents);
  assert.equal((await access(db,auth.store.id)).plan.id,'esencial');
  const approval=await approve(row,Date.now()-1000);
  await syncInvoice(db,approval,mp);
  const result=await access(db,auth.store.id);
  assert.equal(result.state,'active');
  assert.equal(result.plan.publicProducts,500);
  assert.equal(result.plan.products,1000);
 }
});

test('the limit is enforced for merchandising, storefront, public quote and media by authorized product family',async()=>{
 const products=Array.from({length:501},(_,index)=>({
  id:randomUUID(),name:'Producto de prueba '+index,category:'General',active:true,visible:true,basis:'unit',
  priceCents:150000,stock:null,image:'/api/media/'+randomUUID(),
 }));
 const [previous,current]=await Promise.all([
  storeFixture('catalogo-anterior',{products}),storeFixture('catalogo-actual',{products}),
 ]);
 for(const [auth,legacy,limit] of [[previous,true,300],[current,false,500]]){
  await approve(await subscription(auth,{legacy}));
  const actual=(await access(db,auth.store.id)).plan;
  const published=(await publicStore(db,auth.store.slug)).data.products;
  assert.equal(published.length,limit);
  const base={...auth.data,products:products.slice(0,limit)};
  assert.doesNotThrow(()=>enforcePlan(base,base,actual));
  assert.throws(()=>enforcePlan({...base,products:products.slice(0,limit+1)},base,actual),error=>error.status===402);
  for(const [index,permitted] of [[limit-1,true],[limit,false]]){
   const quote=await api('public/'+auth.store.slug+'/quote',null,{items:[{productId:products[index].id,quantity:1}]});
   assert.equal(quote.status,permitted?200:409);
   const id=products[index].image.split('/').at(-1);
   assert.equal(await publicMedia(db,{published:true,store_id:auth.store.id,store_slug:auth.store.slug},id),permitted);
  }
 }
});

test('a new authorization starts after the old paid period and keeps the old entitlement until then',async()=>{
 const auth=await storeFixture('renueva-cupo-impulso');
 const old=await subscription(auth,{legacy:true});
 const lastMonth=new Date();lastMonth.setUTCDate(1);lastMonth.setUTCMonth(lastMonth.getUTCMonth()-1);
 const paymentId=await approve(old,lastMonth.getTime());
 const cutoff=new Date(Date.now()+3600000).toISOString();
 await db.query('UPDATE deltha_billing_payments SET period_end=$1 WHERE id=$2',[cutoff,paymentId]);
 await cancelSubscription(db,auth,mp);
 const current=await subscription(auth,{cycle:'annual'});
 assert.equal(current.data.startsAt,cutoff);
 assert.equal((await access(db,auth.store.id)).plan.publicProducts,300);
 await approve(current,Date.parse(cutoff));
 assert.equal((await access(db,auth.store.id)).plan.publicProducts,300);
 assert.equal((await access(db,auth.store.id,new Date(Date.parse(cutoff)+1000))).plan.publicProducts,500);
});

test('changing a plan in an old mandate preserves its terms through paid status, grace and expiry',async()=>{
 const auth=await storeFixture('cambio-y-gracia');
 const row=await subscription(auth,{legacy:true,planId:'esencial'});
 await approve(row,Date.now()-37*day);
 await changePlan(db,auth,{planId:'impulso',quotedPriceCents:1999900},mp);
 const changed=(await db.query('SELECT * FROM deltha_subscriptions WHERE id=$1',[row.id])).rows[0];
 assert.equal(changed.data.impulsoPublicProducts,undefined);
 const activeId=await approve(changed,Date.now()-1000);
 const active=await access(db,auth.store.id);
 assert.equal(active.plan.publicProducts,300);
 const end=Date.parse(active.validUntil);
 const grace=await access(db,auth.store.id,new Date(end+day));
 assert.equal(grace.state,'grace');
 assert.equal(grace.plan.publicProducts,300);
 assert.equal(grace.writable,true);
 assert.equal((await access(db,auth.store.id,new Date(end+7*day))).state,'expired');
 await db.query('UPDATE deltha_stores SET suspended=true WHERE id=$1',[auth.store.id]);
 assert.equal((await access(db,auth.store.id)).state,'suspended');
 assert.equal((await db.query('SELECT id FROM deltha_billing_payments WHERE id=$1',[activeId])).rows.length,1);
});

test('a production-mode site blocks new Services signups while the explicit test environment can opt in',()=>{
 const saved={...process.env};
 try{
  process.env.NODE_ENV='production';process.env.DELTHA_SERVICES_PREVIEW='true';
  delete process.env.DELTHA_SERVICE_SIGNUP_PREVIEW;
  const selection={operatingType:'services',industry:'consulting',confirmBusiness:true};
  assert.equal(servicesSignupPreview(),false);
  assert.throws(()=>registrationBusiness(selection),error=>error.status===403);
  assert.equal(registrationBusiness({operatingType:'hospitality',industry:'restaurant',confirmBusiness:true}).operatingType,'hospitality');
  process.env.DELTHA_SERVICE_SIGNUP_PREVIEW='true';
  assert.equal(registrationBusiness(selection).operatingType,'services');
 }finally{
  for(const key of ['NODE_ENV','DELTHA_SERVICES_PREVIEW','DELTHA_SERVICE_SIGNUP_PREVIEW']){
   if(saved[key]===undefined)delete process.env[key];else process.env[key]=saved[key];
  }
 }
});

test('Google returns an existing merchant to its selected plan with trusted local navigation',async()=>{
 const holder=await storeFixture('google-ensayo');
 Object.assign(process.env,{GOOGLE_CLIENT_ID:'fixture-client',GOOGLE_CLIENT_SECRET:'fixture-secret'});
 try{
  const subject=randomUUID();
  await db.query('INSERT INTO deltha_google_identities(subject,user_id) VALUES($1,$2)',[subject,holder.user.id]);
  const begun=await beginGoogle(db,new Request(origin),{selection:{planId:'impulso',billingCycle:'annual',url:'https://example.test'}});
  const state=new URL((await begun.json()).url).searchParams.get('state');
  const nonce=(await db.query('SELECT nonce FROM deltha_oauth_states WHERE state_hash=$1',[hash(state)])).rows[0].nonce;
  const request=new Request(origin+'/api/auth/google/callback?state='+state+'&code=fixture',
   {headers:{cookie:begun.headers.get('set-cookie').split(';')[0]}});
  const response=await finishGoogle(db,request,{exchange:async()=>({
   iss:'https://accounts.google.com',aud:process.env.GOOGLE_CLIENT_ID,sub:subject,nonce,
   exp:Math.floor(Date.now()/1000)+3600,email_verified:true,email:holder.user.email,
  })});
  assert.equal(response.status,303);
  assert.equal(response.headers.get('location'),origin+'/panel?plan=impulso&ciclo=anual&seccion=billing');
 }finally{delete process.env.GOOGLE_CLIENT_ID;delete process.env.GOOGLE_CLIENT_SECRET;}
});
