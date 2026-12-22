'use client';
import {useEffect,useState} from 'react';
import {ApiError,api} from '../lib/api';

type Feed={month:string;pending:number;recent:string[]};
type Setup={registration:ServiceWorkerRegistration;key:Uint8Array<ArrayBuffer>};
const preference='sur-order-alerts';

function optedOut(){
  try{return localStorage.getItem(preference)==='off';}catch{return false;}
}

function setPreference(enabled:boolean){
  try{localStorage.setItem(preference,enabled?'on':'off');}catch{/* El permiso del navegador sigue vigente. */}
}

function publicKeyBytes(value:string){
  const base64=value.replaceAll('-','+').replaceAll('_','/').padEnd(Math.ceil(value.length/4)*4,'=');
  return Uint8Array.from(atob(base64),char=>char.charCodeAt(0));
}

async function disableSubscription(subscription:PushSubscription){
  const results=await Promise.allSettled([
    api('admin/order-alerts',{method:'POST',body:JSON.stringify({action:'disable',endpoint:subscription.endpoint})}),
    subscription.unsubscribe(),
  ]);
  if(results.every(result=>result.status==='rejected'))throw Error('No se pudieron desactivar los avisos. Volvé a intentar.');
  setPreference(false);
}

export async function stopOrderAlertsOnSignOut(){
  try{
    const registration=await navigator.serviceWorker?.getRegistration('/admin/');
    const subscription=await registration?.pushManager?.getSubscription();
    if(subscription)await disableSubscription(subscription);
  }catch{/* Cerrar sesión sigue disponible si el navegador no permite consultar sus avisos. */}
}

export default function OrderAlerts({showSettings,onOpen}:{showSettings:boolean;onOpen:()=>void}){
  const [pending,setPending]=useState(0),[newOrders,setNewOrders]=useState<string[]>([]);
  const [setup,setSetup]=useState<Setup|null>(null),[subscription,setSubscription]=useState<PushSubscription|null>(null);
  const [supported,setSupported]=useState<boolean|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');

  useEffect(()=>{
    let active=true,checking=false,previous:Feed|null=null;
    const seen=new Set<string>();
    async function refresh(){
      if(checking||document.visibilityState==='hidden')return;
      checking=true;
      try{
        const next=await api('admin/order-alerts?feed=1') as Feed;
        if(!active)return;
        const received=previous?next.recent.filter(reference=>!seen.has(reference)):[];
        if(previous?.month!==next.month)seen.clear();
        for(const reference of next.recent)seen.add(reference);
        previous=next;
        setPending(next.pending);
        if(received.length)setNewOrders(old=>[...new Set([...old,...received])]);
      }catch{/* La próxima consulta vuelve a comprobar los pedidos. */}
      finally{checking=false;}
    }
    void refresh();
    const timer=setInterval(refresh,20000);
    document.addEventListener('visibilitychange',refresh);
    return()=>{active=false;clearInterval(timer);document.removeEventListener('visibilitychange',refresh);};
  },[]);

  useEffect(()=>{
    if(!showSettings||setup)return;
    let active=true;
    const supported=window.isSecureContext&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
    setSupported(supported);
    if(!supported)return;
    async function prepare(){
      try{
        const [config]=await Promise.all([
          api('admin/order-alerts'),
          navigator.serviceWorker.register('/admin/order-alerts-sw.js',{scope:'/admin/'}),
        ]);
        const registration=await navigator.serviceWorker.ready;
        const existing=await registration.pushManager.getSubscription();
        if(existing&&!optedOut()){
          await api('admin/order-alerts',{method:'POST',body:JSON.stringify({action:'enable',subscription:existing.toJSON()})});
          if(active)setSubscription(existing);
        }
        if(active)setSetup({registration,key:publicKeyBytes(config.publicKey)});
      }catch{if(active)setError('No se pudieron preparar los avisos del dispositivo. Podés volver a abrir Pedidos para reintentar.');}
    }
    void prepare();
    return()=>{active=false;};
  },[showSettings,setup]);

  useEffect(()=>{
    if(!('serviceWorker' in navigator))return;
    function openFromNotification(event:MessageEvent){
      if(event.data?.type==='sur:open-orders'){setNewOrders([]);onOpen();}
    }
    navigator.serviceWorker.addEventListener('message',openFromNotification);
    return()=>navigator.serviceWorker.removeEventListener('message',openFromNotification);
  },[onOpen]);

  async function toggle(){
    if(!setup||busy)return;
    setBusy(true);
    setError('');
    try{
      if(subscription){
        await disableSubscription(subscription);
        setSubscription(null);
      }else{
        // El navegador pide permiso durante este clic, también en la app instalada de iPhone.
        const enabled=await setup.registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:setup.key});
        await api('admin/order-alerts',{method:'POST',body:JSON.stringify({action:'enable',subscription:enabled.toJSON()})});
        setPreference(true);
        setSubscription(enabled);
      }
    }catch(error){
      if(Notification.permission==='denied')setError('Permití las notificaciones en los ajustes de este sitio y volvé a intentar.');
      else setError(error instanceof ApiError?error.message:'No se pudieron cambiar los avisos. Volvé a intentar.');
    }finally{setBusy(false);}
  }

  if(!showSettings&&!newOrders.length)return null;
  return <div className="admin-order-alerts">
    {!!newOrders.length&&<div className="success-box order-arrival" role="status">
      <strong>{newOrders.length===1?'Llegó un pedido nuevo':`Llegaron ${newOrders.length} pedidos nuevos`}</strong>
      <button type="button" className="button outline" onClick={()=>{setNewOrders([]);onOpen();}}>Ver pedidos</button>
    </div>}
    {showSettings&&<details className="order-alert-preferences"><summary><strong>Avisos de pedidos</strong><span>{pending?`${pending} ${pending===1?'pendiente':'pendientes'}`:subscription?'Activados':'Configurar'}</span></summary><section className="order-alert-settings">
      <div><p>El panel te avisa cuando entra un pedido. Activá los avisos del dispositivo para recibirlos también con el panel cerrado.</p></div>
      {supported===false?<p className="small-note">Los avisos en pantalla funcionan con el panel abierto. En iPhone, agregá el panel a la pantalla de inicio y abrilo desde ahí para activar los avisos del dispositivo.</p>:<button type="button" className="button outline" disabled={busy||!setup} aria-pressed={!!subscription} onClick={()=>void toggle()}>{busy?'Guardando…':subscription?'Desactivar avisos en este dispositivo':'Activar avisos en este dispositivo'}</button>}
      {error&&<p className="field-error" role="alert">{error}</p>}
    </section></details>}
  </div>;
}
