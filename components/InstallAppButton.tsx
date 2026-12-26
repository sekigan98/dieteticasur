'use client';
import {useEffect,useState} from 'react';
type InstallPrompt=Event&{prompt:()=>Promise<void>;userChoice:Promise<{outcome:string}>};
export default function InstallAppButton({admin=false}:{admin?:boolean}){
 const [prompt,setPrompt]=useState<InstallPrompt|null>(null),[installed,setInstalled]=useState(false),[instructions,setInstructions]=useState(false),[ios,setIos]=useState(false);
 useEffect(()=>{
  setInstalled(matchMedia('(display-mode: standalone)').matches||(navigator as Navigator&{standalone?:boolean}).standalone===true);
  setIos(/iPad|iPhone|iPod/.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  if(window.isSecureContext&&'serviceWorker' in navigator)void navigator.serviceWorker.register(admin?'/admin/order-alerts-sw.js':'/store-sw.js',{scope:admin?'/admin/':'/'}).catch(()=>{});
  const before=(e:Event)=>{e.preventDefault();setPrompt(e as InstallPrompt);};const done=()=>{setInstalled(true);setPrompt(null);};window.addEventListener('beforeinstallprompt',before);window.addEventListener('appinstalled',done);return()=>{window.removeEventListener('beforeinstallprompt',before);window.removeEventListener('appinstalled',done);};
 },[admin]);
 if(installed)return null;
 return <><button type="button" className="install-app-button" onClick={async()=>{if(prompt){await prompt.prompt();const result=await prompt.userChoice;if(result.outcome==='accepted')setPrompt(null);}else setInstructions(v=>!v);}}>Instalar {admin?'panel':'tienda'}</button>{instructions&&<div className="install-app-instructions" role="status"><strong>{admin?'Panel':'Tienda'} en tu pantalla de inicio</strong><p>{ios?'Abrí esta página en Safari. Tocá Compartir y luego «Agregar a pantalla de inicio». Activá «Abrir como app» si aparece.':'Abrí el menú del navegador y elegí «Instalar aplicación» o «Agregar a pantalla principal». En Android, usá Chrome si tu navegador no muestra esa opción.'}</p><p>El panel y la tienda se instalan por separado. Los pedidos y la facturación necesitan Internet; el panel abierto conserva ventas simples para sincronizarlas después.</p><button type="button" className="text-link" onClick={()=>setInstructions(false)}>Entendido</button></div>}</>;
}
