'use client';
import {useEffect,useId,useRef,useState} from 'react';
import SettingsGroup from './SettingsGroup';

type InstallPrompt=Event&{prompt:()=>Promise<void>;userChoice:Promise<{outcome:string}>};
type RelatedApp={platform:string;url?:string;id?:string};
type InstallNavigator=Navigator&{standalone?:boolean;getInstalledRelatedApps?:()=>Promise<RelatedApp[]>};

export default function InstallAppButton({admin=false,settings=false}:{admin?:boolean;settings?:boolean}){
 const [prompt,setPrompt]=useState<InstallPrompt|null>(null);
 const [platform,setPlatform]=useState<'android'|'ios'|null>(null);
 const [installed,setInstalled]=useState(false),[instructions,setInstructions]=useState(false),[busy,setBusy]=useState(false);
 const instructionsId=useId(),storageKey=`sur-pwa-installed-${admin?'panel':'store'}-v1`;
 const remembered=useRef<Record<string,boolean>>({});

 function rememberInstalled(){
  remembered.current[storageKey]=true;
  try{localStorage.setItem(storageKey,'1');}catch{/* La app instalada también se reconoce sin almacenamiento. */}
  setInstalled(true);setPrompt(null);setInstructions(false);
 }

 useEffect(()=>{
  // El panel registra su worker desde Admin, aunque esta sección no esté abierta.
  if(!admin&&window.isSecureContext&&'serviceWorker' in navigator)void navigator.serviceWorker.register('/store-sw.js',{scope:'/'}).catch(()=>{});
  const nav=navigator as InstallNavigator;
  const ios=/iPad|iPhone|iPod/.test(nav.userAgent)||nav.platform==='MacIntel'&&nav.maxTouchPoints>1;
  const android=/Android/i.test(nav.userAgent);
  if(!ios&&!android)return;
  setPlatform(ios?'ios':'android');
  const display=matchMedia('(display-mode: standalone)'),minimal=matchMedia('(display-mode: minimal-ui)'),fullscreen=matchMedia('(display-mode: fullscreen)');
  const isStandalone=()=>nav.standalone===true||display.matches||minimal.matches||fullscreen.matches;
  let active=true,probeVersion=0;
  const remember=()=>{
   remembered.current[storageKey]=true;
   try{localStorage.setItem(storageKey,'1');}catch{}
   setInstalled(true);setPrompt(null);setInstructions(false);
  };
  const stored=()=>{try{return localStorage.getItem(storageKey)==='1';}catch{return remembered.current[storageKey]===true;}};
  const manifestURL=new URL(admin?'/admin/manifest.webmanifest':'/manifest.webmanifest',location.origin).href;
  const appId=new URL(admin?'/admin/':'/',location.origin).href;
  const refresh=()=>{
   const version=++probeVersion;
   if(isStandalone()){remember();return;}
   setInstalled(stored());
   if(android&&nav.getInstalledRelatedApps)void nav.getInstalledRelatedApps().then(apps=>{
    if(!active||version!==probeVersion)return;
    const found=apps.some(app=>{
     if(app.platform!=='webapp')return false;
     try{return app.url?new URL(app.url,location.origin).href===manifestURL:!!app.id&&new URL(app.id,location.origin).href===appId;}catch{return false;}
    });
    if(found)remember();
   }).catch(()=>{});
  };
  const before=(event:Event)=>{
   if(isStandalone())return;
   event.preventDefault();probeVersion++;
   // Si el navegador vuelve a ofrecer instalarla, también permite reinstalar tras desinstalar.
   remembered.current[storageKey]=false;try{localStorage.removeItem(storageKey);}catch{}
   setInstalled(false);setPrompt(event as InstallPrompt);
  };
  const done=()=>{probeVersion++;remember();};
  const storage=(event:StorageEvent)=>{if(event.key===storageKey||event.key===null)refresh();};
  const visible=()=>{if(document.visibilityState==='visible')refresh();};
  refresh();
  for(const query of [display,minimal,fullscreen])query.addEventListener('change',refresh);
  window.addEventListener('beforeinstallprompt',before);window.addEventListener('appinstalled',done);
  window.addEventListener('pageshow',refresh);window.addEventListener('focus',refresh);window.addEventListener('storage',storage);
  document.addEventListener('visibilitychange',visible);
  return()=>{
   active=false;
   for(const query of [display,minimal,fullscreen])query.removeEventListener('change',refresh);
   window.removeEventListener('beforeinstallprompt',before);window.removeEventListener('appinstalled',done);
   window.removeEventListener('pageshow',refresh);window.removeEventListener('focus',refresh);window.removeEventListener('storage',storage);
   document.removeEventListener('visibilitychange',visible);
  };
 },[admin,storageKey]);

 if(!platform||installed)return null;
 const content=<><button type="button" className="install-app-button" disabled={busy} aria-expanded={instructions} aria-controls={instructions?instructionsId:undefined} onClick={async()=>{
  if(!prompt){setInstructions(value=>!value);return;}
  const invitation=prompt;setPrompt(null);setBusy(true);
  try{
   await invitation.prompt();const result=await invitation.userChoice;
   if(result.outcome==='accepted')rememberInstalled();
  }catch{setInstructions(true);}finally{setBusy(false);}
 }}>Instalar {admin?'panel':'tienda'}</button>{instructions&&<div id={instructionsId} className="install-app-instructions" role="region" aria-label={`Instalar ${admin?'panel':'tienda'}`}><strong>{admin?'Panel':'Tienda'} en tu pantalla de inicio</strong><p>{platform==='ios'?'Abrí esta página en Safari. Tocá Compartir y luego «Agregar a pantalla de inicio». Activá «Abrir como app» si aparece.':'Abrí el menú del navegador y elegí «Instalar aplicación» o «Agregar a pantalla principal». Usá Chrome si tu navegador no muestra esa opción.'}</p><p>El panel y la tienda se instalan por separado. Los pedidos y la facturación necesitan Internet; el panel abierto conserva ventas simples para sincronizarlas después.</p><p>Si ya la agregaste, tocá «Ya la instalé» para ocultar este acceso en este navegador.</p><div className="install-app-actions"><button type="button" className="text-link" onClick={()=>setInstructions(false)}>Entendido</button><button type="button" className="install-app-button" onClick={rememberInstalled}>Ya la instalé</button></div></div>}</>;
 return settings?<SettingsGroup title={`Instalar el ${admin?'panel':'catálogo'}`} description="Acceso directo en Android y iPhone"><p>Abrí {admin?'el panel':'la tienda'} como una aplicación desde la pantalla de inicio del celular.</p>{content}</SettingsGroup>:content;
}
