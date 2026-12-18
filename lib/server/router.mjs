import {agendaMember} from './service-team.mjs';
import {serviceOperationsPreview} from './service-operation-access.mjs';
import {serviceWorkApi} from './service-work-api.mjs';
import {serviceNoticeApi} from './service-notice-api.mjs';
import {inquiriesApi} from './inquiries-api.mjs';
import {bookingsApi} from './bookings-api.mjs';
import {bookingVerificationLink,registerBookingCustomer} from './booking-customers.mjs';
import {businessContext,registrationBusiness,createStoreWithBusiness,assertBusinessEdit,sharedBusinessTools} from './business-profile.mjs';
import {applyServicePreferences} from './business-lifecycle.mjs';
import {servicesApi} from './services-api.mjs';
import {stableJSON} from '../concurrent-edits.mjs';
import {publicCatalogProducts} from '../catalog.mjs';
import {discountApi} from './discount-api.mjs';
import {discountUsage} from './discounts.mjs';
import {workspaceApi} from './workspace-api.mjs';
import {publicWorkData} from '../permissions.mjs';
import {requestRoles} from './security.mjs';
import {sessionList,releaseSession} from './sessions.mjs';
import {editBase,mergeStoreEdit} from './store-edits.mjs';
import {operationsApi} from './operations-api.mjs';
import {publicDirectory} from './directory.mjs';
import {activeReservations,withReservations,reservationView,assertReservationCapacity} from './reservations.mjs';
import {googleStatus,unlinkGoogle,changeOwnPassword} from './operator-accounts.mjs';
import {issuePasswordReset,verifyPasswordCode,completePasswordReset,resetCookie} from './password-reset.mjs';
import {googleReady,beginGoogle,finishGoogle} from './google.mjs';
import {resolveHost,publicShopURL} from './domains.mjs';
import {randomUUID} from 'node:crypto';
import {hostStore,tenantPathAllowed,isPlatformHost} from '../urls.mjs';
import sharp from 'sharp';
import {mediaRecord,publicMedia} from './media-access.mjs';
import {diagnosticError} from './diagnostic-errors.mjs';
import {database} from './db.mjs';
import {available,themes} from '../shop.mjs';
import {AppError,fail,email,password,slug,uuid,validateShop} from './validation.mjs';
import {checkOrigin,jsonBody,boundedBody,rateLimit,passwordHash,passwordMatches,session,newSession,sessionCookie,cookieToken,hash} from './security.mjs';
import {accountLink,sendAccountMail,flushMail} from './mail.mjs';
import {recordSale,voidSale,saleList} from './commerce.mjs';
import {identity,isOperator} from './security.mjs';
import {commercialApi} from './commercial-api.mjs';
import {fiscalApi} from './fiscal-api.mjs';
import {commercialDocumentsApi} from './commercial-api-docs.mjs';
import {access,requireAccess,enforcePlan} from './access.mjs';
import {attachReferral} from './agents.mjs';
import {fiscalProfile} from './fiscal.mjs';
import {checkoutOptions} from '../order-settings.mjs';
import {TERMS_VERSION} from '../legal.mjs';
import {checkOrderOrigin,createOrder,orderList,resolveOrder,orderDetails,updateOrder} from './orders.mjs';
const json=(data,status=200,headers={})=>Response.json(data,{status,headers:{'Cache-Control':'no-store',...headers}});
const noMail=()=>process.env.NODE_ENV==='production'&&(!process.env.RESEND_API_KEY||!process.env.MAIL_FROM);
export async function publicStore(db,name){const {rows}=await db.query("SELECT id,slug,data FROM deltha_stores WHERE slug=$1 AND data->>'published'='true'",[name]);if(!rows[0])return null;const store=rows[0];if(!(await sharedBusinessTools(db,store.id,store.data.businessType)).retail)return null;const entitlement=await access(db,store.id);if(!entitlement.writable)return null;store.data=withReservations(store.data,await activeReservations(db,store.id));const usage=await discountUsage(db,store.id);const theme=entitlement.plan.themes.includes(store.data.theme)?store.data.theme:entitlement.plan.themes[0],base=themes.find(t=>t.id===theme);return{slug:store.slug,data:{...store.data,deliveryOptions:checkoutOptions(store.data),theme,...(!entitlement.plan.customDesign?{font:base.font,background:base.background,heroImage:''}:{}),showHighlights:entitlement.plan.id==='expansion'&&store.data.showHighlights===true,products:publicCatalogProducts(store.data.products,entitlement.plan.publicProducts).map(({barcode,costCents,costRecipe,preparationSector,reorderAt,supplier,...p})=>{const stock=available(p);const {expiresOn,reservedStock,reservedLots,...publicProduct}=p;return{...publicProduct,...(p.promotion?{promotion:{...p.promotion,available:p.promotion.maxUses===null||(usage['product:'+p.promotion.id]||0)<p.promotion.maxUses}}:{}),stock,lotTracking:false,lots:[]};})}};}
async function fiscalStatus(db,storeId){
 if(!storeId)return{vatStatus:null};
 try{return{vatStatus:(await fiscalProfile(db,storeId,'production'))?.vatStatus||null};}
 catch(error){if(!(error instanceof AppError)||error.status!==503)throw error;return{vatStatus:null,unavailable:true};}
}
async function dispatch(request,path,{db:givenDb,providers,defer}={}){
 path=Array.isArray(path)?path.join('/') : path;
 try{
  const method=request.method,key=method+' '+path,host=request.headers.get('host')||new URL(request.url).host,db=givenDb||await database();let tenant=hostStore(host),custom=null;if(path!=='health'&&tenant===null&&!isPlatformHost(host)){custom=await resolveHost(db,host);if(!custom)fail('No encontramos esa dirección.',404);tenant=custom.slug;}if(tenant===false||tenant&&!tenantPathAllowed('/api/'+path,tenant,method))fail('No encontramos esa dirección.',404);
  const orderPath=path.match(/^public\/([a-z0-9-]+)\/(?:orders|quote|table\/(?:order|call))$/);
  if(method==='POST'&&orderPath)checkOrderOrigin(request,orderPath[1],custom?.hostname);
  else if(['POST','PUT','DELETE'].includes(method)&&!['webhooks/mercadopago','jobs/run','print-station/poll','print-station/finish'].includes(path))checkOrigin(request);
  if(key==='GET auth/google/status'){const {user}=await identity(db,request);return json(await googleStatus(db,user));}
  if(key==='POST auth/google/unlink'){const {user}=await identity(db,request);return json(await unlinkGoogle(db,user,request,await jsonBody(request)));}
  if(key==='POST auth/change-password'){const {user}=await identity(db,request);const r=await changeOwnPassword(db,user,await jsonBody(request));return json(r,200,{'Set-Cookie':sessionCookie('',true)});}
  if(key==='GET auth/providers')return json({google:googleReady()});
  if(key==='POST auth/google/start')return beginGoogle(db,request,await jsonBody(request));
  if(key==='GET auth/google/callback')return finishGoogle(db,request);
  const discounts=await discountApi(request,path,db);if(discounts)return discounts;
  const workspace=await workspaceApi(request,path,db);if(workspace)return workspace;
  const operations=await operationsApi(request,path,db);if(operations)return operations;
  const fiscal=await fiscalApi(request,path,db,providers);if(fiscal)return fiscal;
  const documents=await commercialDocumentsApi(request,path,db);if(documents)return documents;
  const ip=(request.headers.get('x-forwarded-for')||'local').split(',').at(-1).trim();
  const bookings=await bookingsApi(db,request,path,ip);if(bookings)return bookings;
  if(key==='POST auth/customer/register')return await registerBookingCustomer(db,request,await jsonBody(request),ip);
  const inquiries=await inquiriesApi(db,request,path,ip);if(inquiries)return inquiries;
  const serviceWork=await serviceWorkApi(db,request,path);if(serviceWork)return serviceWork;
  const notices=await serviceNoticeApi(db,request,path);if(notices)return notices;
  const services=await servicesApi(request,path,db);if(services)return services;
  const extra=await commercialApi(request,path,db,providers);if(extra)return extra;
  if(key==='GET directory'){const p=new URL(request.url).searchParams;return json(await publicDirectory(db,{city:p.get('city')||'',q:p.get('q')||'',page:p.get('page')||1,view:p.get('view')||'directory'}));}
  if(key==='GET health'){await db.query('SELECT 1');return json({status:'ok'});}
  if(method==='POST'&&orderPath&&path.endsWith('/orders')){await rateLimit(db,'orders-ip:'+ip,30,3600);await rateLimit(db,'orders-store:'+orderPath[1],300,3600);return json({order:await createOrder(db,orderPath[1],await jsonBody(request,64*1024))},201);}
  if(key==='GET orders'){const {store}=await session(db,request),params=new URL(request.url).searchParams;return json(await orderList(db,store.id,{status:params.get('status')||'pending',cursor:params.get('cursor'),q:params.get('q')}));}
  if(key==='POST orders/update'){const {user,store}=await session(db,request);return json(await updateOrder(db,store.id,await jsonBody(request,64*1024),user));}
  if(method==='GET'&&/^orders\/[0-9a-f-]+$/i.test(path)){const {store}=await session(db,request);return json(await orderDetails(db,store.id,path.slice(7)));}
  if(key==='POST orders/resolve'){const {user,store}=await session(db,request);return json(await resolveOrder(db,store.id,await jsonBody(request),user));}
  if(key==='POST auth/register'){
   if(noMail())fail('El registro está temporalmente pausado. Falta configurar el correo de confirmación.',503);
   await rateLimit(db,'register-ip:'+ip,5,3600);await rateLimit(db,'register-global',100,3600);
   const body=await jsonBody(request),address=email(body.email),pass=password(body.password),storeSlug=slug(body.slug);
   const name=String(body.name||'').trim(),storeName=String(body.storeName||'').trim();if(!name||name.length>80||!storeName||storeName.length>80)fail('Completá tu nombre y el nombre de tu tienda.');
   if(body.acceptTerms!==true)fail('Aceptá los términos y la política de privacidad para registrarte.');
   const selection=registrationBusiness(body),userId=randomUUID(),storeId=randomUUID(),encoded=await passwordHash(pass);
   try{await db.transaction(async tx=>{await tx.query('INSERT INTO deltha_users(id,name,email,password_hash,terms_version) VALUES($1,$2,$3,$4,$5)',[userId,name,address,encoded,TERMS_VERSION]);await createStoreWithBusiness(tx,{storeId,userId,slug:storeSlug,name:storeName,selection});await attachReferral(tx,storeId,userId,body.referralCode);});}catch(e){if(e.code==='23505')fail('Ese correo o esa dirección de tienda ya están en uso.',409);throw e;}
   const token=await newSession(db,userId,request),link=await accountLink(db,userId,'verify');let mail={};try{mail=await sendAccountMail(address,link,'verify');}catch{mail={mailPending:true};}
   return json({created:true,...mail},201,{'Set-Cookie':sessionCookie(token)});
  }
  if(key==='POST auth/login'){
   await rateLimit(db,'login-ip:'+ip,20);const body=await jsonBody(request),address=email(body.email);
   await rateLimit(db,'login-account:'+address,12);if(typeof body.password!=='string'||body.password.length>128)fail('Correo o contraseña incorrectos.',401);
   const row=(await db.query('SELECT id,password_hash FROM deltha_users WHERE email=$1',[address])).rows[0];
   const encoded=row?.password_hash||'scrypt1.00000000000000000000000000000000.0000000000000000000000000000000000000000000000000000000000000000';
   if(!await passwordMatches(body.password,encoded)||!row)fail('Correo o contraseña incorrectos.',401);
   return json({authenticated:true},200,{'Set-Cookie':sessionCookie(await newSession(db,row.id,request))});
  }
  if(key==='POST auth/logout'){await db.query('DELETE FROM deltha_sessions WHERE token_hash=$1',[hash(cookieToken(request))]);return json({ok:true},200,{'Set-Cookie':sessionCookie('',true)});}
  if(key==='POST onboarding/tour'){const {store}=await session(db,request);await db.query("UPDATE deltha_stores SET data=jsonb_set(data,'{tourCompleted}','true'),revision=revision+1 WHERE id=$1",[store.id]);return json({ok:true});}
  if(key==='GET auth/sessions'){return json(await sessionList(db,hash(cookieToken(request))));}
  if(key==='POST auth/sessions/release'){const body=await jsonBody(request);await rateLimit(db,'session-release:'+hash(cookieToken(request)),10,900);return json(await releaseSession(db,hash(cookieToken(request)),body.id));}
  if(key==='GET auth/context'&&new URL(request.url).searchParams.get('scope')==='status'){
   const auth=await identity(db,request,{storeData:false});
   const [entitlement,fiscal]=await Promise.all([auth.store?access(db,auth.store.id):null,fiscalStatus(db,auth.store?.id)]);
   return json({user:auth.user,role:auth.role,store:auth.store?{id:auth.store.id}:null,access:entitlement,fiscal});
  }
  if(key==='GET auth/context'){try{const auth=await identity(db,request,{storeData:false});const agent=!auth.store&&(auth.user.onboardingKind==='agent'||(await db.query('SELECT user_id FROM deltha_agents WHERE user_id=$1',[auth.user.id])).rows.length>0);return json({authenticated:true,hasStore:!!auth.store,panel:auth.user.passwordChangeRequired?'/cambiar-contrasena':auth.store?'/panel':agent?'/agente':auth.user.onboardingKind==='customer'?'/mis-turnos':'/bienvenida'});}catch(e){if(e instanceof AppError&&e.details?.code==='SESSION_LIMIT')return json({authenticated:true,hasStore:false,panel:'/sesiones'});if(e instanceof AppError&&e.status===401)return json({authenticated:false});throw e;}}
  if(key==='GET auth/me'){const auth=await identity(db,request);if(auth.store)auth.store=await reservationView(db,await editBase(db,auth.store));const agent=(await db.query('SELECT user_id FROM deltha_agents WHERE user_id=$1',[auth.user.id])).rows.length>0;const fiscal=await fiscalStatus(db,auth.store?.id);const ownServiceAgenda=!!(auth.store&&auth.role!=='owner'&&auth.user.verified&&serviceOperationsPreview()&&await agendaMember(db,auth.user.id));return json({...auth,ownServiceAgenda,business:auth.store?await businessContext(db,auth.store,auth.role):null,fiscal,operator:isOperator(auth.user),agent,access:auth.store?await access(db,auth.store.id):null,publicUrl:auth.store?await publicShopURL(db,auth.store):null});}
  if(key==='POST auth/resend'){
   const body=request.headers.get('content-type')?.startsWith('application/json')?await jsonBody(request):{};
   const booking=['turnos','consultas'].includes(body?.destination);
   const {user}=await identity(db,request,{customerOnly:booking});await rateLimit(db,'resend:'+user.id,3,3600);if(user.verified)return json({message:'Tu correo ya está confirmado.'});
   const link=await accountLink(db,user.id,'verify');try{return json({message:'Te enviamos un enlace de confirmación.',...await sendAccountMail(user.email,booking?bookingVerificationLink(link,body.destination):link,body.destination==='consultas'?'inquiry-verify':booking?'booking-verify':'verify')});}catch{fail('No se pudo enviar el correo. Volvé a intentar en unos minutos.',503);}
  }
  if(key==='GET auth/verify'){
   const token=new URL(request.url).searchParams.get('token')||'';if(!/^[a-f0-9]{64}$/.test(token))fail('El enlace no es válido.');
   const verifiedUser=await db.transaction(async tx=>{const row=(await tx.query("DELETE FROM deltha_tokens WHERE token_hash=$1 AND kind='verify' AND expires_at>now() RETURNING user_id",[hash(token)])).rows[0];if(!row)fail('El enlace venció o ya fue utilizado. Pedí otro desde tu panel.');await tx.query('UPDATE deltha_users SET verified=true WHERE id=$1',[row.user_id]);return row.user_id;});
   const ownsStore=(await db.query('SELECT id FROM deltha_stores WHERE owner_id=$1 OR id IN (SELECT store_id FROM deltha_members WHERE user_id=$1 AND active=true)',[verifiedUser])).rows.length,isAgent=(await db.query("SELECT id FROM deltha_users WHERE id=$1 AND (onboarding_kind='agent' OR EXISTS(SELECT 1 FROM deltha_agents WHERE user_id=$1))",[verifiedUser])).rows.length;const booking=new URL(request.url).searchParams.get('destino')==='turnos'||(await db.query("SELECT id FROM deltha_users WHERE id=$1 AND onboarding_kind='customer'",[verifiedUser])).rows.length>0;
   return Response.redirect(new URL(new URL(request.url).searchParams.get('destino')==='consultas'?'/mis-consultas?verificado=1':booking?'/mis-turnos?verificado=1':ownsStore?'/panel?verificado=1':isAgent?'/agente?verificado=1':'/bienvenida?verificado=1',process.env.APP_URL||'http://localhost:3000'),303);
  }
  if(key==='POST auth/forgot'){const result=await issuePasswordReset(db,await jsonBody(request),{ip});if(defer)defer(()=>flushMail(db,{eventKey:result.mailEventKey,limit:1}));return json(result.public);}
  if(key==='POST auth/reset/verify'){const result=await verifyPasswordCode(db,await jsonBody(request),{ip});return json({verified:true,expiresAt:result.expiresAt},200,{'Set-Cookie':resetCookie(result.token,(Date.parse(result.expiresAt)-Date.now())/1000)});}
  if(key==='POST auth/reset'){const result=await completePasswordReset(db,request,await jsonBody(request),{ip});if(defer)defer(()=>flushMail(db,{eventKey:result.mailEventKey,limit:1}));const response=json({message:result.message});response.headers.append('Set-Cookie',resetCookie(''));response.headers.append('Set-Cookie',sessionCookie('',true));return response;}
  if(key==='PUT store'){
   const auth=await session(db,request,{storeData:false}),body=await jsonBody(request,8*1024*1024);
   const store=await db.transaction(async tx=>{const current=(await tx.query('SELECT data,revision FROM deltha_stores WHERE id=$1 AND owner_id=$2 FOR UPDATE',[auth.store.id,auth.user.id])).rows[0];if(!current)fail('Tienda no encontrada.',404);const entitlement=await requireAccess(tx,auth.store.id);assertBusinessEdit(current.data,body);assertBusinessEdit(current.data,body.data);
    const edited=await mergeStoreEdit(tx,{...auth.store,...current},body);assertBusinessEdit(current.data,edited);
    const data=validateShop(edited,current.data,auth.user.verified);const promotionUsage=await discountUsage(tx,auth.store.id);for(const p of data.products)if(p.promotion?.enabled&&p.promotion.maxUses!==null&&p.promotion.maxUses<(promotionUsage['product:'+p.promotion.id]||0))fail('Producto «'+p.name+'»: el límite de la promoción no puede ser menor que sus usos consumidos o reservados.',409,{productId:p.id,productName:p.name});assertReservationCapacity(current.data,data,await activeReservations(tx,auth.store.id));enforcePlan(data,current.data,entitlement.plan);const fiscal=await fiscalProfile(tx,auth.store.id,'production');if(fiscal?.enabled&&fiscal.vatStatus==='responsable'&&data.products.some(p=>p.active&&p.vatId==null))fail('Con ARCA habilitada como responsable inscripto, cada producto activo necesita su alícuota de IVA.');
    if(body.serviceSetup!==undefined){
     if(data.businessType!=='services'||data.onboardingCompleted!==true||!body.serviceSetup||typeof body.serviceSetup!=='object')
      fail('Revisá el cierre del asistente de Servicios.');
     const preview=await applyServicePreferences(tx,{id:auth.store.id,...current},auth.user,body.serviceSetup,{onboarding:true});
     if(preview.unpublish)data.published=false;
    }
    if(data.businessType==='services'){
     const tools=await sharedBusinessTools(tx,auth.store.id,'services');
     const changedProducts=stableJSON(edited.products)!==stableJSON(current.data.products)||stableJSON(edited.categories)!==stableJSON(current.data.categories);
     if(!tools.inventory){
      if(changedProducts)fail('Activá Productos o Insumos para modificar el inventario.',403);
      data.products=current.data.products;data.categories=current.data.categories;
     }
     if(data.published&&!tools.retail)fail('Activá Venta de productos antes de publicar la vidriera.',403);
    }
    const previousProducts=new Map(current.data.products.map(p=>[p.id,p]));
    for(const p of data.products){const old=previousProducts.get(p.id);if(old?.stock!==null&&old?.stock!==undefined&&p.stock===null)fail('Conservá el control de stock de los productos existentes para poder anular ventas.');}
    const refs=[...new Set([data.logo,data.heroImage||'',...data.products.flatMap(p=>[p.image,...(p.images||[])])].filter(s=>s.startsWith('/api/media/')).map(s=>s.split('/').at(-1)))];
    if(refs.length){const owned=(await tx.query('SELECT id FROM deltha_media WHERE store_id=$1 AND id=ANY($2::uuid[])',[auth.store.id,refs])).rows;if(owned.length!==refs.length)fail('Una imagen no pertenece a esta tienda.',403);}
    await tx.query('UPDATE deltha_stores SET data=$1,revision=revision+1 WHERE id=$2 AND owner_id=$3',[JSON.stringify(data),auth.store.id,auth.user.id]);return{...auth.store,data,revision:current.revision+1};});return json({store:await reservationView(db,await editBase(db,store))});
  }
  if(key==='GET sales'){const {store}=await session(db,request,{storeData:false});const params=new URL(request.url).searchParams;return json(await saleList(db,store.id,{cursor:params.get('cursor'),start:params.get('start'),end:params.get('end'),q:params.get('q')}));}
  if(key==='POST sales'){const {user,store}=await session(db,request,{storeData:false});const body=await jsonBody(request);return json({sale:await recordSale(db,store.id,body,user)},201);}
  if(key==='POST sales/void'){const {store,user}=await session(db,request,{storeData:false});const body=await jsonBody(request);return json({sale:await voidSale(db,store.id,body.id,user.id,{afterFiscalCredit:body.afterFiscalCredit===true})});}
  if(key==='POST media'){
   const {store}=await session(db,request,{storeData:false});await requireAccess(db,store.id);await rateLimit(db,'media:'+store.id,240,3600);await rateLimit(db,'media-minute:'+store.id,60,60);
   const buffer=await boundedBody(request,3*1024*1024);let output;
   try{const processor=sharp(buffer,{limitInputPixels:20000000,pages:1});const metadata=await processor.metadata();if(!['png','jpeg','webp'].includes(metadata.format))fail('Usá una imagen PNG, JPG o WebP.');output=await processor.rotate().resize({width:1400,height:1400,fit:'inside',withoutEnlargement:true}).webp({quality:80}).toBuffer();}catch(e){if(e instanceof AppError)throw e;fail('No se pudo leer la imagen. Usá PNG, JPG o WebP de hasta 3 MB.');}
   if(output.length>700000)fail('La imagen sigue siendo muy grande. Probá con una imagen más simple.');
   const id=randomUUID();await db.transaction(async tx=>{await tx.query('SELECT id FROM deltha_stores WHERE id=$1 FOR UPDATE',[store.id]);const entitlement=await requireAccess(tx,store.id);const total=Number((await tx.query('SELECT coalesce(sum(octet_length(content)),0)::text AS bytes FROM deltha_media WHERE store_id=$1',[store.id])).rows[0].bytes);if(total+output.length>entitlement.plan.imageMB*1024*1024)fail('Llegaste a los '+entitlement.plan.imageMB+' MB de imágenes de tu plan.');await tx.query('INSERT INTO deltha_media(id,store_id,content,mime) VALUES($1,$2,$3,$4)',[id,store.id,output,'image/webp']);});return json({url:'/api/media/'+id},201);
  }
  if(method==='GET'&&path.startsWith('media/')){
   const id=path.slice(6);if(!uuid(id))fail('Imagen no encontrada.',404);
   const record=await mediaRecord(db,id);
   if(!record||tenant&&tenant!==record.store_slug)fail('Imagen no encontrada.',404);
   const shared=await publicMedia(db,record,id);
   if(!shared){
    try{const {store}=await session(db,request,{storeData:false});if(store.id!==record.store_id)fail('Imagen no encontrada.',404);}
    catch{fail('Imagen no encontrada.',404);}
   }
   const image=(await db.query('SELECT content,mime FROM deltha_media WHERE id=$1 AND store_id=$2',[id,record.store_id])).rows[0];
   if(!image)fail('Imagen no encontrada.',404);
   return new Response(new Uint8Array(image.content),{headers:{'Content-Type':image.mime,'Cache-Control':shared?'public, max-age=300':'private, no-store','X-Content-Type-Options':'nosniff'}});
  }
  if(method==='GET'&&path.startsWith('public/')){const store=await publicStore(db,slug(path.slice(7)));if(!store)fail('Esta tienda todavía no está publicada.',404);return json(store);}
  fail('No encontramos esa dirección.',404);
 }catch(error){if(error instanceof AppError&&error.details?.code==='STORE_CONFLICT'){const db=givenDb||await database();error.details.currentStore=await reservationView(db,await editBase(db,error.details.currentStore));}if(request.method==='GET'&&path==='auth/verify'&&error instanceof AppError)return Response.redirect(new URL('/ingresar?confirmacion=vencida',process.env.APP_URL||'http://localhost:3000'),303);const failure=error instanceof AppError?null:diagnosticError('api',error);return json({error:error instanceof AppError?error.message:'No se pudo completar la operación. Intentá nuevamente.',...(failure?{reference:failure.reference}:{}),...(error instanceof AppError&&error.details?{details:error.details}:{})},error instanceof AppError?error.status:500);}
}

export async function handle(request,path,options={}){const response=await dispatch(request,path,options);const role=requestRoles.get(request);if(role&&role!=='owner'&&response.headers.get('content-type')?.includes('application/json'))return new Response(JSON.stringify(publicWorkData(await response.json())),{status:response.status,headers:response.headers});return response;}
