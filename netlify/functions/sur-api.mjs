import {printingApi,receiptStationApi} from '../../lib/server/printing.mjs';
import {directoryApi} from '../../lib/server/directory.mjs';
import {couponsApi,previewCoupon} from '../../lib/server/coupons-api.mjs';
import {saveCatalog} from '../../lib/server/catalog-save.mjs';
import {createWebOrder,webOrdersApi} from '../../lib/server/orders.mjs';
import {notifyOrderSaved,orderAlertsApi} from '../../lib/server/order-alerts.mjs';
import {fiscalConfigApi} from '../../lib/server/fiscal-config.mjs';
import {fiscalApi} from '../../lib/server/fiscal-api.mjs';
import {publicProducts} from '../../lib/inventory.mjs';
import {recoverStock} from '../../lib/server/stock-transaction.mjs';
import {reconcileStockPools} from '../../lib/stock.mjs';
import { catalogCategories } from '../../lib/product-options.mjs';
import { prepareProductImage } from '../../lib/server/images.mjs';
import { financeApi } from '../../lib/server/finance-api.mjs';
import { randomUUID } from 'node:crypto';
import { validateProducts, buildQuote, buildMessage,normalizeName } from '../../lib/catalog.mjs';
import { stores, readCatalog, emptyCatalog } from '../../lib/server/store.mjs';
import { HttpError, json, configured, authenticated, passwordMatches, sessionCookie, requireAdmin, bodyJSON, rateLimit, errorResponse } from '../../lib/server/security.mjs';

export function createHandler(getStores = stores,notifyOrder=notifyOrderSaved) {
  return async function handler(req, context = {}) {
    try {
      const path = new URL(req.url).pathname.replace(/\/$/, '');
      const method = req.method;
      if(path==='/api/admin/coupons')return await couponsApi(req,getStores());
      if(path==='/api/coupon-preview')return await previewCoupon(req,getStores(),context.ip||'unknown');
      if(path==='/api/orders'&&method==='POST'){
        const services=getStores();
        const response=await createWebOrder(req,services,context.ip||'unknown');
        if(response.status===201){
          // El pedido ya está guardado. Un fallo en el aviso no altera la respuesta al cliente.
          const delivery=response.clone().json().then(({reference})=>notifyOrder(services.security,reference)).catch(()=>{});
          let timeout;
          try{await Promise.race([delivery,new Promise(done=>{timeout=setTimeout(done,2000);})]);}
          finally{clearTimeout(timeout);}
        }
        return response;
      }
      if(path==='/api/health'&&method==='GET')return json({ok:true,service:'dietetica-sur'});
      if(path==='/api/admin/printing')return await printingApi(req,getStores());
      if(path.startsWith('/api/receipt-station/'))return await receiptStationApi(req,getStores(),path.split('/').pop(),context.ip||'unknown');
      if(path==='/api/admin/directory')return await directoryApi(req,getStores());
      if(path==='/api/admin/orders')return await webOrdersApi(req,getStores());
      if(path==='/api/admin/order-alerts')return await orderAlertsApi(req,getStores());
      if(path==='/api/admin/catalogo-uber-eats'){
        const {uberCatalogApi}=await import('../../lib/server/uber-catalog.mjs');
        return await uberCatalogApi(req,getStores());
      }
      if(path==='/api/admin/fiscal-config')return await fiscalConfigApi(req,getStores());
      if(path==='/api/admin/fiscal')return await fiscalApi(req,getStores());
      if (path === '/api/admin/finance') { requireAdmin(req); return await financeApi(req,getStores().finance,getStores().catalog,getStores().fiscal); }
      if (path.startsWith('/api/image/') && method === 'GET') {
        const id = path.split('/').pop();
        if (!/^[a-f0-9-]{36}$/.test(id)) throw new HttpError(404, 'Imagen no encontrada.');
        const images=getStores().images;
        const thumb=new URL(req.url).searchParams.get('w')==='480';
        const entry = (thumb?await images.getWithMetadata(id+'-480',{type:'arrayBuffer'}):null)||await images.getWithMetadata(id, {type:'arrayBuffer'});
        if (!entry) throw new HttpError(404, 'Imagen no encontrada.');
        return new Response(entry.data, {headers:{'Content-Type':entry.metadata.mime, 'Cache-Control':'public, max-age=31536000, immutable', 'X-Content-Type-Options':'nosniff'}});
      }
      if (path === '/api/admin/image' && method === 'POST') {
        requireAdmin(req);
        if (req.headers.get('origin') !== new URL(req.url).origin) throw new HttpError(403, 'Origen no permitido.');
        const reader = req.body?.getReader(); if(!reader) throw new HttpError(400,'Falta la imagen.');
        let length=0; const chunks=[];
        while(true) {const {value,done}=await reader.read();if(done)break;length+=value.length;if(length>3000000){await reader.cancel();throw new HttpError(413,'La imagen debe pesar menos de 3 MB.');}chunks.push(value);}
        const bytes=Buffer.concat(chunks);
        let photo;try{photo=await prepareProductImage(bytes);}catch(e){throw new HttpError(400,e.message);}
        const id=randomUUID();const {images,security}=getStores();
        await rateLimit(security,'image','admin',500,3600000);
        await images.set(id,photo.full,{metadata:{mime:'image/webp',width:photo.width,height:photo.height}});
        await images.set(id+'-480',photo.thumbnail,{metadata:{mime:'image/webp'}});
        return json({image:`/api/image/${id}`,width:photo.width,height:photo.height,bytes:photo.full.length});
      }
      if (path === '/api/session' && method === 'GET') return json({authenticated: authenticated(req), configured: configured()});
      if (path === '/api/session' && method === 'POST') {
        if (!configured()) throw new HttpError(503, 'Falta configurar el acceso al panel. Consultá la guía de instalación.');
        const body = await bodyJSON(req, 2000);
        const {security} = getStores();
        await rateLimit(security, 'login', context.ip || 'unknown', 10);
        if (!passwordMatches(body.password)) throw new HttpError(401, 'La contraseña es incorrecta.');
        return json({authenticated: true}, 200, {'Set-Cookie': sessionCookie(req)});
      }
      if (path === '/api/session' && method === 'DELETE') {
        await bodyJSON(req, 100);
        return json({authenticated: false}, 200, {'Set-Cookie': sessionCookie(req, true)});
      }
      if (path === '/api/catalog' && method === 'GET') {
        const services=getStores();await recoverStock(services.catalog,services.finance);const {catalog: store}=services; const catalog = await readCatalog(store);
        return json({...catalog, products: catalog.published ? publicProducts(catalog.products.filter(p => p.active)) : []});
      }
      if (path === '/api/admin/catalog') {
        requireAdmin(req);
        const services=getStores();await recoverStock(services.catalog,services.finance);const {catalog: store}=services;
        if (method === 'GET') return json(await readCatalog(store));
        if(method==='POST'){
          const body=await bodyJSON(req);
          if(!['addScannedProduct','addPurchaseProduct'].includes(body.action))throw new HttpError(400,'Acción de catálogo inválida.');
          const fromPurchase=body.action==='addPurchaseProduct';
          for(let attempt=0;attempt<8;attempt++){
          const previous=await store.getWithMetadata('catalog',{type:'json'}),raw=previous?.data||emptyCatalog();
          if(raw.inventoryPending||raw.fiscalPending||raw.fiscalSettingsLock?.until>Date.now())throw new HttpError(409,'Hay una actualización en curso. Reintentá al terminar; el producto sigue abierto.');
          let product,stockPools;
          try{
            [product]=validateProducts([body.product]);
            if(!fromPurchase&&!product.barcode)throw Error('Conservá el código escaneado antes de guardar.');
            if(fromPurchase&&(product.stockMode!=='shared'||product.stockQuantity!==0||product.stockUnits!==1||product.variants.length))throw Error('El producto nuevo debe iniciar con stock compartido en cero. Las cantidades se reciben al guardar la compra.');
            const existing=raw.products?.find(p=>p.id===product.id);if(existing&&JSON.stringify(existing)===JSON.stringify(product))return json(await readCatalog(store));
            if(fromPurchase&&raw.products?.some(p=>normalizeName(p.name)===normalizeName(product.name)))throw Error('Ya existe un producto con ese nombre. Buscalo en la compra o activá su control de stock desde Productos.');
            validateProducts([...(raw.products||[]),product]);
            stockPools=reconcileStockPools(raw.stockPools,[product]);
          }catch(e){throw new HttpError(400,e.message);}
          const products=[...(raw.products||[]),product],next={...raw,products,categories:catalogCategories({...raw,products}),stockPools,stockVersion:randomUUID(),version:randomUUID(),updatedAt:new Date().toISOString()};
          const result=await store.setJSON('catalog',next,previous?{onlyIfMatch:previous.etag}:{onlyIfNew:true});
          if(result.modified)return json(await readCatalog(store),201);
          }
          throw new HttpError(409,'El catálogo sigue recibiendo cambios. Volvé a guardar el producto; la carga sigue abierta.','CATALOG_BUSY');
        }
        if(method==='PUT')return await saveCatalog(await bodyJSON(req,2500000),services);
      }
      if (path === '/api/quote' && method === 'POST') {
        const body = await bodyJSON(req, 20000);
        const services=getStores();await recoverStock(services.catalog,services.finance);const {catalog: store, security}=services;
        await rateLimit(security, 'quote', context.ip || 'unknown', 40, 600000);
        const catalog = await readCatalog(store);
        if (!catalog.published) throw new HttpError(409, 'El catálogo está en preparación. Consultanos por WhatsApp.');
        if (body.catalogVersion !== catalog.version) throw new HttpError(409, 'Los precios cambiaron. Actualizá el catálogo y revisá tu pedido antes de continuar.');
        let quote;
        try { quote = buildQuote(catalog, body); } catch(e) { throw new HttpError(400, e.message); }
        // No se guarda información personal del visitante: abrir WhatsApp no confirma un pedido.
        const reference = `DS-${randomUUID().slice(0, 8).toUpperCase()}`;
        const message = buildMessage(quote, catalog.settings, reference);
        return json({quote, reference, message, whatsappUrl: `https://wa.me/${catalog.settings.whatsapp}?text=${encodeURIComponent(message)}`});
      }
      throw new HttpError(404, 'Ruta no encontrada.');
    } catch (error) { return errorResponse(error); }
  };
}
export default createHandler();
export const config = { path: ['/api/catalog', '/api/session', '/api/admin/catalog', '/api/quote', '/api/admin/image', '/api/image/:id', '/api/admin/finance','/api/admin/fiscal','/api/admin/fiscal-config','/api/orders','/api/admin/orders','/api/admin/order-alerts','/api/admin/catalogo-uber-eats','/api/admin/directory','/api/admin/printing','/api/receipt-station/pair','/api/receipt-station/poll','/api/receipt-station/finish','/api/health','/api/admin/coupons','/api/coupon-preview'] };
