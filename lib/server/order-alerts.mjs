import webPush from 'web-push';
import {inventoryToday} from '../inventory.mjs';
import {bodyJSON,requireAdmin,json,HttpError} from './security.mjs';

const devicesKey='order-alert-devices-v1';
const keysKey='order-alert-vapid-v1';
const webPushSubject='https://dieteticasur.com.ar';

function endpointOf(value){
  if(typeof value!=='string'||value.length>1500)throw new HttpError(400,'La suscripción del dispositivo no es válida.');
  let url;
  try{url=new URL(value);}catch{throw new HttpError(400,'La suscripción del dispositivo no es válida.');}
  const domains=['fcm.googleapis.com','push.services.mozilla.com','push.apple.com','notify.windows.com'];
  const approved=domains.some(domain=>url.hostname===domain||url.hostname.endsWith(`.${domain}`));
  if(url.protocol!=='https:'||url.port||url.username||url.password||url.hash||!approved){
    throw new HttpError(400,'Este servicio de notificaciones no está admitido.');
  }
  return url.href;
}

function validatedSubscription(input){
  const endpoint=endpointOf(input?.endpoint);
  const {p256dh,auth}=input?.keys||{};
  if(typeof p256dh!=='string'||typeof auth!=='string'||!/^[\w-]{87}$/.test(p256dh)||!/^[\w-]{22}$/.test(auth)
    ||Buffer.from(p256dh,'base64url')[0]!==4){
    throw new HttpError(400,'La suscripción del dispositivo no es válida. Volvé a habilitar los avisos.');
  }
  return {endpoint,keys:{p256dh,auth}};
}

async function pushKeys(store){
  const existing=await store.get(keysKey,{type:'json'});
  if(existing)return existing;
  const keys=webPush.generateVAPIDKeys();
  const result=await store.setJSON(keysKey,keys,{onlyIfNew:true});
  if(result.modified)return keys;
  const saved=await store.get(keysKey,{type:'json'});
  if(!saved)throw new HttpError(503,'Volvé a intentar activar los avisos.');
  return saved;
}

async function updateDevices(store,update){
  for(let attempt=0;attempt<6;attempt++){
    const current=await store.getWithMetadata(devicesKey,{type:'json'});
    const devices=current?.data?.devices||[];
    const next=update(devices);
    if(next===devices)return;
    const result=await store.setJSON(devicesKey,{devices:next},current?{onlyIfMatch:current.etag}:{onlyIfNew:true});
    if(result.modified)return;
  }
  throw new HttpError(409,'Los avisos se están actualizando. Volvé a intentar.');
}

export async function orderAlertsApi(req,services){
  requireAdmin(req);
  const url=new URL(req.url);
  if(req.method==='GET'&&url.searchParams.get('feed')==='1'){
    const month=inventoryToday().slice(0,7);
    const current=await services.finance.get('web-orders-'+month,{type:'json'});
    const orders=current?.orders||[];
    return json({
      month,
      pending:orders.filter(order=>['pending','confirming'].includes(order.status)).length,
      recent:orders.slice(-30).map(({reference})=>reference),
    });
  }
  const store=services.security;
  if(req.method==='GET')return json({publicKey:(await pushKeys(store)).publicKey});
  if(req.method!=='POST')throw new HttpError(405,'Método no permitido.');

  const body=await bodyJSON(req,4000);
  if(body.action==='disable'){
    const endpoint=endpointOf(body.endpoint);
    await updateDevices(store,devices=>devices.some(device=>device.endpoint===endpoint)?devices.filter(device=>device.endpoint!==endpoint):devices);
    return json({enabled:false});
  }
  if(body.action!=='enable')throw new HttpError(400,'Acción de avisos no válida.');
  const subscription=validatedSubscription(body.subscription);
  await pushKeys(store);
  await updateDevices(store,devices=>{
    const other=devices.filter(device=>device.endpoint!==subscription.endpoint);
    if(other.length>=24)throw new HttpError(409,'Se alcanzó el límite de dispositivos. Desactivá los avisos en uno para liberar su lugar.');
    return [...other,subscription];
  });
  return json({enabled:true});
}

export async function notifyOrderSaved(store,reference,{send=webPush.sendNotification.bind(webPush)}={}){
  if(!/^DS-[A-F0-9]{16}$/.test(reference))return;
  const devices=(await store.get(devicesKey,{type:'json'}))?.devices||[];
  if(!devices.length)return;
  const keys=await store.get(keysKey,{type:'json'});
  if(!keys)return;

  const payload=JSON.stringify({reference});
  const expired=new Map();
  await Promise.allSettled(devices.map(async device=>{
    try{
      const subscription=validatedSubscription(device);
      await send(subscription,payload,{TTL:3600,urgency:'high',timeout:1600,vapidDetails:{subject:webPushSubject,...keys}});
    }catch(error){
      if([404,410].includes(error?.statusCode))expired.set(device.endpoint,device.keys);
    }
  }));
  if(expired.size){
    await updateDevices(store,current=>current.filter(device=>{
      const stale=expired.get(device.endpoint);
      return !stale||device.keys.p256dh!==stale.p256dh||device.keys.auth!==stale.auth;
    }));
  }
}
