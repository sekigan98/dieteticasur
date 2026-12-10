import {createWebOrder,webOrdersApi} from '../../lib/server/orders.mjs';
import {fiscalConfigApi} from '../../lib/server/fiscal-config.mjs';
import {fiscalApi} from '../../lib/server/fiscal-api.mjs';
import {publicProducts} from '../../lib/inventory.mjs';
import {recoverStock} from '../../lib/server/stock-transaction.mjs';
import {guardReservations} from '../../lib/reservations.mjs';
import {reconcileStockPools} from '../../lib/stock.mjs';
import { catalogCategories,sellableOptions } from '../../lib/product-options.mjs';
import { prepareProductImage } from '../../lib/server/images.mjs';
import { financeApi } from '../../lib/server/finance-api.mjs';
import { randomUUID } from 'node:crypto';
import { validateProducts, validateSettings, buildQuote, buildMessage } from '../../lib/catalog.mjs';
import { stores, readCatalog, emptyCatalog } from '../../lib/server/store.mjs';
import { HttpError, json, configured, authenticated, passwordMatches, sessionCookie, requireAdmin, bodyJSON, rateLimit, errorResponse } from '../../lib/server/security.mjs';

export function createHandler(getStores = stores) {
  return async function handler(req, context = {}) {
    try {
      const path = new URL(req.url).pathname.replace(/\/$/, '');
      const method = req.method;
      if(path==='/api/orders'&&method==='POST')return await createWebOrder(req,getStores(),context.ip||'unknown');
      if(path==='/api/admin/orders')return await webOrdersApi(req,getStores());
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
          if(body.action!=='addScannedProduct')throw new HttpError(400,'Acción de catálogo inválida.');
          const previous=await store.getWithMetadata('catalog',{type:'json'}),raw=previous?.data||emptyCatalog();
          if(raw.inventoryPending||raw.fiscalPending||raw.fiscalSettingsLock?.until>Date.now())throw new HttpError(409,'Hay una actualización en curso. Reintentá al terminar; el producto sigue abierto.');
          let product,stockPools;
          try{
            [product]=validateProducts([body.product]);
            if(!product.barcode)throw Error('Conservá el código escaneado antes de guardar.');
            const existing=raw.products?.find(p=>p.id===product.id);if(existing&&JSON.stringify(existing)===JSON.stringify(product))return json(await readCatalog(store));
            validateProducts([...(raw.products||[]),product]);
            stockPools=reconcileStockPools(raw.stockPools,[product]);
          }catch(e){throw new HttpError(400,e.message);}
          const products=[...(raw.products||[]),product],next={...raw,products,categories:catalogCategories({...raw,products}),stockPools,stockVersion:randomUUID(),version:randomUUID(),updatedAt:new Date().toISOString()};
          const result=await store.setJSON('catalog',next,previous?{onlyIfMatch:previous.etag}:{onlyIfNew:true});
          if(!result.modified)throw new HttpError(409,'El catálogo cambió al mismo tiempo. Reintentá guardar el producto.');
          return json(await readCatalog(store),201);
        }
        if (method === 'PUT') {
          const body = await bodyJSON(req);
          let products, settings, categories;
          try { products = validateProducts(body.products); settings = validateSettings(body.settings);categories=catalogCategories({products,categories:body.categories}); } catch(e) { throw new HttpError(400, e.message); }
          const previous = await store.getWithMetadata('catalog', {type: 'json'});
          if ((previous?.data.version || 'initial') !== body.version) throw new HttpError(409, 'El catálogo cambió desde otro dispositivo. Exportá tu borrador, recargá y volvé a aplicar los cambios.');
          if ((previous?.data.stockVersion||'initial') !== (body.stockVersion||'initial')) throw new HttpError(409,'El stock cambió por una venta o desde otro dispositivo. Exportá tu borrador y actualizá antes de guardar.');
          if(previous?.data.fiscalSettingsLock?.until>Date.now())throw new HttpError(409,'La configuración fiscal se está guardando. Reintentá al terminar.');
          if(previous?.data.fiscalPending)throw new HttpError(409,'Hay una factura pendiente. Resolvé la emisión antes de guardar el catálogo.');
          if(previous?.data.inventoryPending)throw new HttpError(409,'Hay una venta en proceso. Actualizá antes de guardar.');
          if (body.published === true && !products.some(p => p.active&&sellableOptions(p).length)) throw new HttpError(400, 'Agregá al menos un producto disponible antes de publicar.');
          let stockPools;try{stockPools=reconcileStockPools(previous?.data.stockPools,products);guardReservations(previous?.data.stockReservations,products,stockPools,previous?.data.stockPools);}catch(e){throw new HttpError(400,e.message,'PRODUCT_STOCK_UNIT',e.details);}
          const next = {stockReservations:previous?.data.stockReservations||{},products, categories, settings,stockVersion:randomUUID(),stockPools, published: body.published === true, version: randomUUID(), updatedAt: new Date().toISOString()};
          const result = await store.setJSON('catalog', next, previous ? {onlyIfMatch: previous.etag} : {onlyIfNew: true});
          if (!result.modified) throw new HttpError(409, 'Otra persona guardó cambios al mismo tiempo. Recargá el catálogo.');
          return json(await readCatalog(store));
        }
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
export const config = { path: ['/api/catalog', '/api/session', '/api/admin/catalog', '/api/quote', '/api/admin/image', '/api/image/:id', '/api/admin/finance','/api/admin/fiscal','/api/admin/fiscal-config','/api/orders','/api/admin/orders'] };
