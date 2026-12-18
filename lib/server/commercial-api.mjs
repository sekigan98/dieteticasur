import {exportStore} from './store-export.mjs';
import {runReconciliation} from './reconcile-job.mjs';
import {payoutConfiguration,payoutBudgetUsed} from './payout-config.mjs';
import {agentReferrals,agentCommissions,agentPayouts} from './agent-ledger.mjs';
import {operatorWorkspace} from './operator-workspace.mjs';
import {operatorDiagnosis,operatorOverview} from './operator-overview.mjs';
import {manualPlan,clearManualPlan,temporaryPassword} from './operator-accounts.mjs';
import {issuePasswordReset} from './password-reset.mjs';
import {attachReferral} from './agents.mjs';
import {domainSettings,claimDomain,verifyDomain,removeDomain} from './domains.mjs';
import {campaignList,saveCampaign,queueCampaign,cancelCampaign,mailPreferences} from './campaigns.mjs';
import {operator,operatorAccess,beginAuthenticator,activateAuthenticator} from './operators.mjs';
import {changeAgentRate,listOperatorAgents} from './agent-rates.mjs';
import {randomUUID} from 'node:crypto';
import {launchChecks} from './readiness.mjs';
import {billingQuotes} from './promotions.mjs';
import {identity,session,reauthenticate,rateLimit,passwordHash,newSession,sessionCookie,secret,hash  ,cookieToken} from './security.mjs';
import {fail,email,password,uuid,slug} from './validation.mjs';
import {validCUIT} from '../fiscal.mjs';
import {unseal,sameSecret,audit} from './vault.mjs';
import {plans,planForAuthorization} from '../plans.mjs';
import {TERMS_VERSION} from '../legal.mjs';
import {planRank} from '../billing.mjs';
import {quoteUpgrade,startUpgrade,publicUpgrade} from './upgrades.mjs';
import {registrationBusiness,createStoreWithBusiness} from './business-profile.mjs';
import {access,currentPaidPayment} from './access.mjs';
import {createMpClient,mpConfigured,verifyNotification} from './mercadopago.mjs';
import {startSubscription,changePlan,cancelSubscription,syncSubscription,syncInvoice,syncPayment,reconcileStore} from './billing.mjs';
import {enrollAgent,agentDashboard,reservePayout,sendPayout,reconcilePayout,agentBalance,approvePayout,withholding} from './agents.mjs';
import {publicFiscalProfile,saveFiscalProfile,generateFiscalCSR,checkFiscalProfile,enableFiscalProfile,resetFiscalRequest,arcaFor} from './fiscal.mjs';
import {platformSettings,legalReady,commercialReady,acceptTerms} from './platform.mjs';
import {accountLink,sendAccountMail,flushMail,queueMail} from './mail.mjs';
import {serviceRequest,resolveServiceRequest} from './requests.mjs';
import {jsonBody,boundedBody} from './security.mjs';
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
export async function commercialApi(request,path,db,{mp:providedMp,arcaFactory=arcaFor}={}){
 const key=request.method+' '+path,mp=providedMp||createMpClient();
 if(key==='POST service-requests')return json(await serviceRequest(db,request,await jsonBody(request)),201);
 if(key==='GET platform')return json({settings:await platformSettings(db),plans,paymentsConfigured:mpConfigured()});
 if(key==='POST terms/accept'){const auth=await identity(db,request),body=await jsonBody(request);if(body.acceptTerms!==true)fail('Confirmá la aceptación de las condiciones.');await audit(db,auth.user.id,'terms.accepted',auth.user.id,{version:TERMS_VERSION});return json(await acceptTerms(db,auth.user));}
 if(key==='POST store/create'){const auth=await identity(db,request),body=await jsonBody(request),name=String(body.storeName||'').trim(),address=slug(body.slug);if(!name||name.length>80||body.acceptTerms!==true)fail('Completá el nombre del comercio y aceptá las condiciones.');await rateLimit(db,'create-store:'+auth.user.id,5,3600);try{const id=await db.transaction(async tx=>{await tx.query('SELECT id FROM deltha_users WHERE id=$1 FOR UPDATE',[auth.user.id]);const existing=(await tx.query('SELECT id FROM deltha_stores WHERE owner_id=$1',[auth.user.id])).rows[0];if(existing)return existing.id;const id=randomUUID();await createStoreWithBusiness(tx,{storeId:id,userId:auth.user.id,slug:address,name,selection:registrationBusiness(body)});await attachReferral(tx,id,auth.user.id,body.referralCode);await tx.query('UPDATE deltha_users SET terms_version=$1 WHERE id=$2',[TERMS_VERSION,auth.user.id]);await audit(tx,auth.user.id,'store.created',id,{termsVersion:TERMS_VERSION});return id;});return json({id,message:'Tu comercio ya tiene su espacio.'},201);}catch(e){if(e.code==='23505')fail('Esa dirección de tienda ya está en uso.',409);throw e;}}
 if(key==='POST agents/register'){
  const body=await jsonBody(request),name=String(body.name||'').trim(),address=email(body.email),pass=password(body.password);if(!name||name.length>80||body.acceptTerms!==true)fail('Completá tu nombre y aceptá las condiciones.');if(process.env.NODE_ENV==='production'&&(!process.env.RESEND_API_KEY||!process.env.MAIL_FROM))fail('El registro está temporalmente pausado.',503);await rateLimit(db,'agent-register:'+request.headers.get('x-forwarded-for'),5,3600);const id=randomUUID();try{await db.query("INSERT INTO deltha_users(id,name,email,password_hash,terms_version,onboarding_kind) VALUES($1,$2,$3,$4,$5,'agent')",[id,name,address,await passwordHash(pass),TERMS_VERSION]);}catch(e){if(e.code==='23505')fail('Ese correo ya está registrado. Ingresá con tu cuenta para sumarte al programa.',409);throw e;}const token=await newSession(db,id,request),link=await accountLink(db,id,'verify');let mail;try{mail=await sendAccountMail(address,link,'verify');}catch{mail={mailPending:true};}return new Response(JSON.stringify({created:true,...mail}),{status:201,headers:{'Content-Type':'application/json','Cache-Control':'no-store','Set-Cookie':sessionCookie(token)}});
 }
 if(['GET agents/referrals','GET agents/commissions','GET agents/payouts'].includes(key)){const {user}=await identity(db,request),params=new URL(request.url).searchParams;if(!(await db.query('SELECT user_id FROM deltha_agents WHERE user_id=$1',[user.id])).rows.length)fail('Completá tus datos para activar el programa.',403);const fn=key==='GET agents/referrals'?agentReferrals:key==='GET agents/commissions'?agentCommissions:agentPayouts;return json(await fn(db,user.id,{q:params.get('q'),cursor:params.get('cursor')}));}
 if(key==='GET agents/me'){const {user}=await identity(db,request);return json(await agentDashboard(db,user));}
 if(key==='PUT agents/me'){const {user}=await identity(db,request),body=await jsonBody(request);await reauthenticate(db,user,body);return json(await enrollAgent(db,user,body));}
 if(key==='POST agents/request-payout'){const {user}=await identity(db,request),body=await jsonBody(request);if(!user.verified)fail('Confirmá tu correo.',403);const invoiceReference=String(body.invoiceReference||'').trim();if(invoiceReference.length<5||invoiceReference.length>120)fail('Ingresá la referencia del comprobante por tus comisiones para la revisión de Deltha.');const row=await reservePayout(db,user.id,body.requestId,process.env.MP_PAYOUT_ENABLED==='true'?'automatic':'manual',user.id,{invoiceReference});return json({message:'Liquidación solicitada. Deltha revisará el comprobante y el destino antes del envío.',id:row.id});}
 if(key==='GET billing'){
  const {store}=await session(db,request);
  const [subscriptions,payments,upgrades,quotes,entitlement]=await Promise.all([
   db.query("SELECT id,plan_id,price_cents,status,checkout_url,data->>'billingCycle' AS billing_cycle,data->>'startsAt' AS starts_at,data->'impulsoPublicProducts' AS impulso_public_products FROM deltha_subscriptions WHERE store_id=$1 AND status NOT IN ('cancelled','failed') ORDER BY created_at DESC LIMIT 1",[store.id]),
   db.query('SELECT id,plan_id,amount_cents,refunded_cents,status,period_start,period_end FROM deltha_billing_payments WHERE store_id=$1 ORDER BY approved_at DESC LIMIT 36',[store.id]),
   db.query("SELECT * FROM deltha_upgrade_orders WHERE store_id=$1 AND status NOT IN ('expired','failed','refunded') ORDER BY created_at DESC LIMIT 1",[store.id]),
   billingQuotes(db,store.id),access(db,store.id),
  ]);
  const subscription=subscriptions.rows[0]||null;
  const applicablePlans=subscription?plans.map(plan=>planForAuthorization(plan.id,subscription.impulso_public_products)):plans;
  const configured=mpConfigured()&&(process.env.MP_MODE==='production'||process.env.NODE_ENV!=='production'&&process.env.MP_ALLOW_TEST_CHECKOUT==='true')&&legalReady(await platformSettings(db));
  return json({upgrade:publicUpgrade(upgrades.rows[0]),...quotes,access:entitlement,subscription,payments:payments.rows,plans:applicablePlans,configured});
 }
 if(key==='POST billing/subscribe'){const auth=await session(db,request),body=await jsonBody(request);await commercialReady(db);if(process.env.MP_MODE!=='production'&&!(process.env.NODE_ENV!=='production'&&process.env.MP_ALLOW_TEST_CHECKOUT==='true'))fail('La contratación pública todavía no está habilitada. Completá la conexión de producción de Mercado Pago.',503);if(auth.user.termsVersion!==TERMS_VERSION)fail('Aceptá las condiciones actualizadas antes de contratar.',403);if(body.confirmRecurring!==true&&body.confirmMonthly!==true||!Number.isSafeInteger(body.quotedPriceCents))fail('Confirmá el importe y la frecuencia del débito.');await rateLimit(db,'checkout:'+auth.store.id,10,3600);return json(await startSubscription(db,auth,body,mp));}
 if(key==='POST billing/upgrade-quote'){const auth=await session(db,request),body=await jsonBody(request);await commercialReady(db);await rateLimit(db,'upgrade-quote:'+auth.store.id,20,3600);return json(await quoteUpgrade(db,auth,body));}
 if(key==='POST billing/upgrade-pay'){const auth=await session(db,request),body=await jsonBody(request);await commercialReady(db);if(process.env.MP_MODE!=='production'&&!(process.env.NODE_ENV!=='production'&&process.env.MP_ALLOW_TEST_CHECKOUT==='true'))fail('Los cobros reales todavía no están habilitados.',503);if(auth.user.termsVersion!==TERMS_VERSION)fail('Aceptá las condiciones actualizadas.',403);await rateLimit(db,'upgrade-pay:'+auth.store.id,10,3600);return json(await startUpgrade(db,auth,body,mp));}
 if(key==='POST billing/change'){const auth=await session(db,request),body=await jsonBody(request);if(body.confirmRecurring!==true&&body.confirmMonthly!==true||!Number.isSafeInteger(body.quotedPriceCents))fail('Confirmá el nuevo importe y la frecuencia del débito.');const paid=await currentPaidPayment(db,auth.store.id);if(paid&&new Date(paid.period_end)>new Date()&&planRank(body.planId)>planRank(paid.plan_id))fail('Calculá la diferencia por los días restantes para subir de plan.',409);const sub=(await db.query("SELECT data FROM deltha_subscriptions WHERE store_id=$1 AND status NOT IN ('cancelled','failed')",[auth.store.id])).rows[0];if(body.billingCycle&&(sub?.data.billingCycle||'monthly')!==body.billingCycle)fail('Cancelá la renovación actual antes de autorizar una frecuencia diferente. Conservás el período pagado.',409);if(auth.user.termsVersion!==TERMS_VERSION)fail('Aceptá las condiciones actualizadas antes de cambiar el plan.',403);return json(await changePlan(db,auth,body,mp));}
 if(key==='POST billing/cancel'){const auth=await session(db,request),body=await jsonBody(request);if(body.confirm!==true)fail('Confirmá la baja del débito automático.');return json(await cancelSubscription(db,auth,mp));}
 if(key==='POST billing/sync'){const auth=await session(db,request);await rateLimit(db,'billing-sync:'+auth.store.id,6,3600);return json(await reconcileStore(db,auth.store.id,mp));}
 if(key==='POST webhooks/mercadopago'){
  const typeHeader=request.headers.get('content-type')||'';
  const body=typeHeader.startsWith('application/json')?await jsonBody(request,65536):Object.fromEntries(new URLSearchParams(Buffer.from(await boundedBody(request,65536)).toString()));
  const {type,id}=verifyNotification(request,body);
  if(type==='ignored')return json({received:true});
  await rateLimit(db,'provider-notification:'+type+':'+id.toLowerCase(),30,60);
  if(type==='subscription')await syncSubscription(db,id,mp);
  if(type==='invoice')await syncInvoice(db,id,mp);
  if(type==='payment')await syncPayment(db,id,mp);
  if(type==='payout'){
   const rows=(await db.query('SELECT id FROM deltha_payouts WHERE provider_id=$1 OR transaction_id=$1',[id])).rows;
   for(const row of rows)await reconcilePayout(db,row.id,mp);
  }
  return json({received:true});
 }
 if(path==='fiscal/profile'){
  const auth=await session(db,request);if(request.method==='GET')return json(await publicFiscalProfile(db,auth.store.id,new URL(request.url).searchParams.get('environment')||'production'));
  if(request.method==='PUT'){const body=await jsonBody(request);await reauthenticate(db,auth.user,body);return json(await saveFiscalProfile(db,auth.user,auth.store.id,body));}
 }
 if(['POST fiscal/csr','POST fiscal/check','POST fiscal/enable','POST fiscal/reset-request'].includes(key)){const auth=await session(db,request),body=await jsonBody(request);await rateLimit(db,'fiscal-config:'+auth.store.id,12,3600);if(path!=='fiscal/check')await reauthenticate(db,auth.user,body);const fn=path==='fiscal/reset-request'?()=>resetFiscalRequest(db,auth.user,auth.store.id,body):path==='fiscal/csr'?()=>generateFiscalCSR(db,auth.user,auth.store.id,body):path==='fiscal/check'?()=>checkFiscalProfile(db,auth.user,auth.store.id,body.environment,arcaFactory):()=>enableFiscalProfile(db,auth.user,auth.store.id,body);return json(await fn());}
 if(key==='GET export'){
  const auth=await session(db,request,{storeData:false});
  if(auth.role!=='owner')fail('La exportación está a cargo del titular.',403);
  await rateLimit(db,'store-export:'+auth.store.id,12,900);
  const body=await exportStore(db,auth.store.id);
  return new Response(JSON.stringify(body),{headers:{'Content-Type':'application/json','Cache-Control':'private, no-store','Content-Disposition':'attachment; filename="deltha-mi-negocio.json"'}});
 }
 if(key==='POST privacy/request'){const {user}=await identity(db,request),body=await jsonBody(request),kind=String(body.kind),message=String(body.message||'').trim();if(!['access','rectification','closure','deletion','withdrawal'].includes(kind)||message.length<5||message.length>1500)fail('Elegí la solicitud y describí qué necesitás.');await rateLimit(db,'privacy:'+user.id,3,86400);await db.query('INSERT INTO deltha_privacy_requests(id,user_id,kind,message) VALUES($1,$2,$3,$4)',[randomUUID(),user.id,kind,message]);return json({message:'Solicitud registrada. Deltha la revisará y te contactará por el correo de tu cuenta.'});}
 if(key==='GET domains'){const {store}=await session(db,request);return json(await domainSettings(db,store));}
 if(['POST domains/claim','POST domains/verify','POST domains/remove'].includes(key)){const {user,store}=await session(db,request);if(!user.verified)fail('Confirmá tu correo antes de conectar un dominio.',403);const body=await jsonBody(request);await rateLimit(db,'domains:'+store.id,12,3600);if(path.endsWith('/remove')){if(body.confirm!==true)fail('Confirmá la desconexión del dominio.');await reauthenticate(db,user,body);return json(await removeDomain(db,user,store));}return json(path.endsWith('/claim')?await claimDomain(db,user,store,body):await verifyDomain(db,user,store));}
 if(key==='GET mail/preferences'){const {user}=await identity(db,request);return json(await mailPreferences(db,user));}
 if(key==='PUT mail/preferences'){const {user}=await identity(db,request),body=await jsonBody(request);await mailPreferences(db,user);await db.query('UPDATE deltha_mail_preferences SET news=$1,updated_at=now() WHERE user_id=$2',[body.news===true,user.id]);return json({message:'Preferencias guardadas.'});}
 if(key==='POST mail/unsubscribe'){const body=await jsonBody(request);if(!/^[a-f0-9]{64}$/.test(String(body.token)))fail('El enlace no es válido.');await db.query('UPDATE deltha_mail_preferences SET news=false,updated_at=now() WHERE token=$1',[body.token]);return json({message:'Ya no recibirás novedades. Conservás los avisos necesarios sobre tu cuenta y tus pagos.'});}
 if(key==='GET operator/overview'){await operator(db,request);return json(await operatorOverview(db));}
 if(key==='GET operator/diagnosis'){
  const {user}=await operator(db,request);
  await rateLimit(db,'operator-diagnosis:'+user.id,30,60);
  const diagnosis=await operatorDiagnosis(db);
  await audit(db,user.id,'operator.diagnosis.viewed','platform',{incidents:diagnosis.incidents.length});
  return json(diagnosis);
 }
 if(key==='GET operator/workspace'){await operator(db,request);return json(await operatorWorkspace(db));}
 if(key==='POST operator/workspace'){const body=await jsonBody(request),{user}=await operator(db,request,body);if(body.action==='notice'){const n=body.notice;if(!n||typeof n.title!=='string'||n.title.length>100||typeof n.message!=='string'||n.message.length>800||n.active&&(!n.title.trim()||!n.message.trim()))fail('Revisá el título y el mensaje del aviso.');await db.query("INSERT INTO deltha_platform(key,data) VALUES('service-notice',$1) ON CONFLICT(key) DO UPDATE SET data=EXCLUDED.data,updated_at=now()",[JSON.stringify({title:n.title.trim(),message:n.message.trim(),active:n.active===true})]);await audit(db,user.id,'notice.saved','platform');return json({ok:true});}if(body.action==='support-done'&&uuid(body.id)){await db.query("UPDATE deltha_support SET status='done' WHERE id=$1",[body.id]);await audit(db,user.id,'support.done',body.id);return json({ok:true});}fail('Elegí una acción válida.');}
 if(key==='GET operator/campaigns'){await operator(db,request);return json({campaigns:await campaignList(db)});}
 if(key==='POST operator/campaigns'){const body=await jsonBody(request),{user}=await operator(db,request,body);if(body.action==='queue')return json(await queueCampaign(db,user,body));if(body.action==='cancel')return json(await cancelCampaign(db,user,body.id));if(body.action==='test'){await rateLimit(db,'campaign-test:'+user.id,3,3600);const saved=await saveCampaign(db,user,body);await queueMail(db,{key:'campaign-test-'+saved.campaign.id+'-'+saved.campaign.revision,to:user.email,subject:'[Vista previa] '+saved.campaign.subject,text:saved.campaign.body});return json({...saved,message:'La prueba quedó en cola para tu correo de administrador.'});}return json(await saveCampaign(db,user,body));}
 if(key==='GET operator/access'){const {user}=await operator(db,request);return json(await operatorAccess(db,user));}
 if(key==='POST operator/authenticator/begin'||key==='POST operator/authenticator/activate'){const {user}=await operator(db,request),body=await jsonBody(request);return json(await (path.endsWith('/begin')?beginAuthenticator:activateAuthenticator)(db,user,body));}
 if(key==='GET operator'){const {user}=await operator(db,request),factor=await operatorAccess(db,user);const stores=(await db.query('SELECT s.id,s.owner_id,s.slug,s.data->>\'name\' AS name,s.suspended,s.created_at,u.email,u.verified FROM deltha_stores s JOIN deltha_users u ON u.id=s.owner_id ORDER BY s.created_at DESC LIMIT 100')).rows,agents=await listOperatorAgents(db),payouts=(await db.query('SELECT p.id,p.agent_id,p.amount_cents,p.withheld_cents,p.status,p.method,p.data,p.created_at,u.name AS agent_name FROM deltha_payouts p JOIN deltha_users u ON u.id=p.agent_id ORDER BY p.created_at DESC,p.id DESC LIMIT 100')).rows,requests=(await db.query('SELECT r.*,u.email FROM deltha_privacy_requests r JOIN deltha_users u ON u.id=r.user_id WHERE r.status=\'pending\' ORDER BY r.created_at LIMIT 100')).rows,readiness={database:!!process.env.DATABASE_URL,encryption:(process.env.DATA_ENCRYPTION_KEY||'').length>=43,mail:!!process.env.RESEND_API_KEY&&!!process.env.MAIL_FROM,payments:mpConfigured(),paymentMode:process.env.MP_MODE||'missing',operators:!!process.env.OPERATOR_EMAILS,secondFactor:factor.personal||factor.legacy,jobs:(process.env.JOBS_SECRET||'').length>=43,legal:legalReady(await platformSettings(db)),payouts:process.env.MP_PAYOUT_ENABLED==='true',payoutSignature:!!process.env.MP_PAYOUT_KEY_BASE64};const serviceRequests=(await db.query("SELECT * FROM deltha_service_requests WHERE status='pending' ORDER BY created_at LIMIT 100")).rows;const enriched=await Promise.all(stores.map(async store=>({...store,access:await access(db,store.id),subscription:(await db.query("SELECT plan_id,price_cents,status,data->>'billingCycle' AS cycle FROM deltha_subscriptions WHERE store_id=$1 AND status NOT IN ('cancelled','failed') ORDER BY created_at DESC LIMIT 1",[store.id])).rows[0]||null})));const {checks,configured,lastJobAt}=await launchChecks(db);return json({plans,factor,payoutConfiguration:{...payoutConfiguration(),usedCents:await payoutBudgetUsed(db)},launch:{checks,configured,lastJobAt},stores:enriched,agents,payouts,requests,serviceRequests,readiness,settings:await platformSettings(db)});}
 if(key==='POST operator/unlock'){const body=await jsonBody(request),auth=await operator(db,request,body),token=secret();await db.query("INSERT INTO deltha_tokens(token_hash,user_id,kind,expires_at) VALUES($1,$2,$3,now()+interval '5 minutes')",[hash(token),auth.user.id,'operator:'+hash(cookieToken(request))]);return json({operatorToken:token});}
 if(key==='POST operator/action'){
  const body=await jsonBody(request),auth=await operator(db,request,body),action=body.action;
  if(action==='store-plan')return json(await manualPlan(db,auth.user,body));
  if(action==='store-plan-clear')return json(await clearManualPlan(db,auth.user,body));
  if(action==='temporary-password')return json(await temporaryPassword(db,auth.user,body));
  if(action==='account-recovery'){if(!uuid(body.userId))fail('Cuenta inválida.');const user=(await db.query('SELECT email FROM deltha_users WHERE id=$1',[body.userId])).rows[0];if(!user)fail('Cuenta no encontrada.',404);const r=await issuePasswordReset(db,{email:user.email},{ip:'operator:'+auth.user.id});await flushMail(db,{eventKey:r.mailEventKey,limit:1});return json({message:'Se solicitó el código de recuperación al correo del titular. El código no se muestra al operador.'});}
  if(action==='settings'){const s=body.settings||{},legalName=String(s.legalName||'').trim(),cuit=String(s.cuit||'').replace(/[-\s]/g,''),address=String(s.address||'').trim(),contactEmail=email(s.contactEmail),phone=String(s.phone||'').trim();if(!legalName||legalName.length>120||!validCUIT(cuit)||!address||address.length>200||phone.length>30)fail('Revisá los datos legales y de contacto.');const data={legalName,cuit,address,contactEmail,phone,termsReviewed:s.termsReviewed===true};await db.query("INSERT INTO deltha_platform(key,data) VALUES('public',$1) ON CONFLICT(key) DO UPDATE SET data=EXCLUDED.data,updated_at=now()",[JSON.stringify(data)]);await audit(db,auth.user.id,'platform.settings','public');return json({message:'Datos comerciales actualizados.'});}
  if(action==='store-suspend'){if(!uuid(body.storeId))fail('Comercio inválido.');await db.query('UPDATE deltha_stores SET suspended=$1 WHERE id=$2',[body.suspended===true,body.storeId]);await audit(db,auth.user.id,'store.suspended',body.storeId,{suspended:body.suspended===true});return json({message:'Estado actualizado.'});}
  if(action==='agent-rate')return json(await changeAgentRate(db,auth.user,body));
  if(action==='agent-rate-history'){if(!uuid(body.agentId))fail('Agente inválido.');return json({rateHistory:(await db.query('SELECT previous_rate_bps,rate_bps,effective_at,reason,revision FROM deltha_agent_rate_changes WHERE agent_id=$1 ORDER BY revision DESC LIMIT 50',[body.agentId])).rows});}
  if(action==='agent-review'){if(!uuid(body.agentId)||!['active','suspended','pending'].includes(body.status)||body.status==='active'&&body.verifiedIdentity!==true)fail('Confirmá la revisión de identidad, datos fiscales y titularidad de la cuenta.');await db.query('UPDATE deltha_agents SET status=$1 WHERE user_id=$2',[body.status,body.agentId]);await audit(db,auth.user.id,'agent.reviewed',body.agentId,{status:body.status});return json({message:'Agente actualizado.'});}
  if(action==='agent-details'){const row=(await db.query('SELECT profile FROM deltha_agents WHERE user_id=$1',[body.agentId])).rows[0];if(!row)fail('Agente no encontrado.',404);await audit(db,auth.user.id,'agent.details_accessed',body.agentId);return json({profile:unseal(row.profile,'agent/'+body.agentId),balance:await agentBalance(db,body.agentId)});}
  if(action==='payout-reserve')return json({payout:await reservePayout(db,body.agentId,body.requestId,body.method==='automatic'?'automatic':'manual',auth.user.id)});
  if(action==='payout-approve'){await approvePayout(db,body.payoutId,auth.user,body);return json({message:'Liquidación aprobada para el envío programado.'});}
  if(action==='payout-send'){const row=(await db.query('SELECT status,data FROM deltha_payouts WHERE id=$1',[body.payoutId])).rows[0];if(row?.status==='ready'&&!row.data.approvedAt)await approvePayout(db,body.payoutId,auth.user,body);return json(await sendPayout(db,body.payoutId,mp));}
  if(action==='payout-sync')return json(await reconcilePayout(db,body.payoutId,mp));
  if(action==='payout-refund-reviewed'){const reference=String(body.reference||'').trim();if(reference.length<5||reference.length>120)fail('Ingresá la referencia de la revisión y reversión de retenciones.');await reconcilePayout(db,body.payoutId,mp);await db.transaction(async tx=>{const row=(await tx.query('SELECT * FROM deltha_payouts WHERE id=$1 FOR UPDATE',[body.payoutId])).rows[0];if(row?.status!=='review'||!['refunded','error','canceled','rejected'].includes(row.data.providerStatus))fail('La devolución no está completamente confirmada por el proveedor.',409);await tx.query('UPDATE deltha_payouts SET status=$1,data=data||$2::jsonb WHERE id=$3',[row.data.providerStatus==='refunded'?'refunded':'failed',JSON.stringify({taxReversalReference:reference}),row.id]);await audit(tx,auth.user.id,'payout.tax_reversal_reviewed',row.id,{reference});});return json({message:'Devolución y tratamiento de retenciones revisados. El saldo vuelve a estar disponible.'});}
  if(action==='payout-manual-paid'){const reference=String(body.reference||'').trim(),invoiceReference=String(body.invoiceReference||'').trim();if(reference.length<5||reference.length>120||invoiceReference.length<5||invoiceReference.length>120)fail('Ingresá la referencia real de transferencia y del comprobante del agente.');await db.transaction(async tx=>{const row=(await tx.query('SELECT * FROM deltha_payouts WHERE id=$1 FOR UPDATE',[body.payoutId])).rows[0];if(!row||row.method!=='manual'||!['ready','paid'].includes(row.status))fail('La liquidación no admite confirmación manual.',409);if(row.status==='paid'){if(row.transfer_reference!==reference)fail('La liquidación ya se confirmó con otra referencia.',409);return;}const tax=withholding(body,Number(row.amount_cents));await tx.query("UPDATE deltha_payouts SET status='paid',transfer_reference=$1,data=$2,withheld_cents=$3,updated_at=now() WHERE id=$4",[reference,JSON.stringify({...row.data,invoiceReference,taxCertificate:tax.certificate}),tax.cents,row.id]);await audit(tx,auth.user.id,'payout.manual_confirmed',row.id,{reference,invoiceReference});});return json({message:'Transferencia registrada como pagada.'});}
  if(action==='payout-cancel'){const row=(await db.query("UPDATE deltha_payouts SET status='cancelled' WHERE id=$1 AND status='ready' RETURNING id",[body.payoutId])).rows[0];if(!row)fail('Solo se cancelan liquidaciones que todavía no se enviaron.',409);await audit(db,auth.user.id,'payout.cancelled',body.payoutId);return json({message:'Liquidación cancelada. El saldo vuelve a estar disponible.'});}
  if(action==='service-details'||action==='service-cancel'){if(!uuid(body.id))fail('Solicitud inválida.');const r=(await db.query('SELECT * FROM deltha_service_requests WHERE id=$1',[body.id])).rows[0];if(!r)fail('Solicitud no encontrada.',404);const store=(await db.query('SELECT s.id,s.slug FROM deltha_stores s JOIN deltha_users u ON u.id=s.owner_id WHERE u.email=$1',[r.email])).rows[0];if(action==='service-cancel'){if(body.verifiedIdentity!==true||!store||r.kind!=='cancel')fail('Verificá la identidad y la solicitud de baja.');return json(await cancelSubscription(db,{user:auth.user,store},mp));}await audit(db,auth.user.id,'service_request.details',r.id);return json({serviceDetails:{id:r.id,reference:r.reference,store,payments:store?(await db.query('SELECT id,plan_id,amount_cents,refunded_cents,status,period_end FROM deltha_billing_payments WHERE store_id=$1 ORDER BY approved_at DESC LIMIT 36',[store.id])).rows:[]}});}
  if(action==='service-reconcile'){const r=(await db.query('SELECT s.id FROM deltha_service_requests r JOIN deltha_users u ON u.email=r.email JOIN deltha_stores s ON s.owner_id=u.id WHERE r.id=$1',[uuid(body.id)?body.id:null])).rows[0];if(!r)fail('No se encontró un comercio vinculado.',404);return json(await reconcileStore(db,r.id,mp));}
  if(action==='service-resolve')return json(await resolveServiceRequest(db,auth.user,body));
  if(action==='privacy-done'){await db.query("UPDATE deltha_privacy_requests SET status='resolved' WHERE id=$1",[body.id]);await audit(db,auth.user.id,'privacy.resolved',body.id);return json({message:'Solicitud marcada como resuelta.'});}
  fail('Acción desconocida.');
 }
 if(key==='POST jobs/run'){
  if(!sameSecret(request.headers.get('authorization'),'Bearer '+process.env.JOBS_SECRET)||(process.env.JOBS_SECRET||'').length<43)fail('Trabajo no autorizado.',401);
  return json(await runReconciliation(db,{mp,arcaFactory}));
 }
 return null;
}
