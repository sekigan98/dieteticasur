importScripts('/pwa-runtime.js');
/* Service worker del panel. Los avisos no incluyen datos del cliente. */
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));

self.addEventListener('push',event=>{
  let reference='';
  try{reference=event.data?.json()?.reference||'';}catch{/* Aviso genérico. */}
  const validReference=typeof reference==='string'&&/^DS-[A-F0-9]{16}$/.test(reference)?reference:'';
  event.waitUntil(self.registration.showNotification('Nuevo pedido · Dietética Sur',{
    body:validReference?`Pedido ${validReference} listo para revisar.`:'Entró un pedido en el panel.',
    tag:validReference||'dietetica-sur-pedido',
    icon:'/admin/icon-192.png',
  }));
});

self.addEventListener('notificationclick',event=>{
  event.notification.close();
  event.waitUntil((async()=>{
    const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const panel=windows.find(client=>{
      const url=new URL(client.url);
      return url.origin===self.location.origin&&url.pathname.startsWith('/admin/');
    });
    if(panel){
      panel.postMessage({type:'sur:open-orders'});
      await panel.focus();
    }else await self.clients.openWindow('/admin/?seccion=pedidos');
  })());
});
