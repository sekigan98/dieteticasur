export const productAddedEvent='sur:product-added';

/** Confirmación local: no solicita permisos de notificaciones. */
export function announceProductAdded(name){
  if(typeof window==='undefined')return;
  window.dispatchEvent(new CustomEvent(productAddedEvent,{detail:{name:String(name||'').slice(0,240)}}));
  try{
    if(!window.matchMedia('(prefers-reduced-motion: reduce)').matches&&typeof navigator.vibrate==='function')navigator.vibrate(25);
  }catch{/* Algunos navegadores no admiten vibración. El aviso visual sigue disponible. */}
}
