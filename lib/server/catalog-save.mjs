import {randomUUID} from 'node:crypto';
import {mergeCatalogChanges} from '../concurrent-edits.mjs';
import {validateProducts,validateSettings} from '../catalog.mjs';
import {catalogCategories,sellableOptions} from '../product-options.mjs';
import {reconcileStockPools} from '../stock.mjs';
import {guardReservations} from '../reservations.mjs';
import {catalogView,emptyCatalog} from './store.mjs';
import {recoverStock} from './stock-transaction.mjs';
import {HttpError,json} from './security.mjs';

export async function saveCatalog(body,services){
 const store=services.catalog;
 for(let attempt=0;attempt<8;attempt++){
  await recoverStock(store,services.finance);
  const previous=await store.getWithMetadata('catalog',{type:'json'}),raw=previous?.data||emptyCatalog(),current=catalogView(raw);
  let edited=body;
  if(body.baseCatalog){try{edited=mergeCatalogChanges(body.baseCatalog,body,current);}catch(error){throw new HttpError(409,error.message,'CATALOG_CONFLICT',{currentCatalog:current});}}
  else{
   if(current.version!==body.version)throw new HttpError(409,'El catálogo cambió desde otro dispositivo. Exportá tu borrador, recargá y volvé a aplicar los cambios.');
   if(current.stockVersion!==(body.stockVersion||'initial'))throw new HttpError(409,'El stock cambió. Actualizá antes de guardar.');
  }
  if(raw.fiscalSettingsLock?.until>Date.now()||raw.fiscalPending||raw.inventoryPending)throw new HttpError(409,'Hay una operación fiscal o de stock pendiente. Terminá esa operación y volvé a guardar; tu borrador se conserva.');
  let products,settings,categories,stockPools;
  try{products=validateProducts(edited.products);settings=validateSettings(edited.settings);categories=catalogCategories({products,categories:edited.categories});}catch(error){throw new HttpError(400,error.message);}
  if(edited.published===true&&!products.some(p=>p.active&&sellableOptions(p).length))throw new HttpError(400,'Agregá al menos un producto disponible antes de publicar.');
  try{stockPools=reconcileStockPools(raw.stockPools,products);guardReservations(raw.stockReservations,products,stockPools,raw.stockPools);}catch(error){throw new HttpError(400,error.message,'PRODUCT_STOCK_UNIT',error.details);}
  const next={...raw,products,settings,categories,stockPools,stockReservations:raw.stockReservations||{},stockVersion:randomUUID(),version:randomUUID(),published:edited.published===true,updatedAt:new Date().toISOString()};
  const result=await store.setJSON('catalog',next,previous?{onlyIfMatch:previous.etag}:{onlyIfNew:true});
  if(result.modified)return json(catalogView(next));
 }
 throw new HttpError(409,'El catálogo sigue recibiendo cambios. Volvé a guardar; tu borrador se conserva.','CATALOG_BUSY');
}
